import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyDokuWebhookSignature } from "@/lib/doku-snap";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { responseCode: "2005200", responseMessage: "JOZO DOKU Webhook Ready" },
    { status: 200 }
  );
}

export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}

export async function POST(request: Request) {
  let rawBody = "";
  try {
    rawBody = await request.text();
    const signatureHeader = request.headers.get("x-signature");
    const timestampHeader = request.headers.get("x-timestamp");
    const authHeader = request.headers.get("authorization") || "";
    const accessToken = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    const isValidSig = verifyDokuWebhookSignature({
      signatureHeader,
      timestampHeader,
      rawBody,
      endpointPath: "/api/webhooks/doku/qris",
      accessToken,
    });

    if (!isValidSig) {
      return NextResponse.json(
        { responseCode: "4015200", responseMessage: "Unauthorized Signature" },
        { status: 401 }
      );
    }

    const payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
    const partnerRef = String(
      payload.originalPartnerReferenceNo || payload.partnerReferenceNo || ""
    ).trim();
    const dokuRef = String(
      payload.originalReferenceNo || payload.referenceNo || ""
    ).trim();
    const latestStatus = String(payload.latestTransactionStatus || "").trim();
    const statusDesc = String(payload.transactionStatusDesc || "").trim();
    const paidTimeRaw = payload.paidTime ? String(payload.paidTime) : null;

    if (!partnerRef && !dokuRef) {
      // Allow empty/health-check ping from DOKU dashboard when saving Notify URL
      if (!rawBody || rawBody.trim() === "" || rawBody.trim() === "{}") {
        return NextResponse.json(
          { responseCode: "2005200", responseMessage: "Successful" },
          { status: 200 }
        );
      }
      return NextResponse.json(
        { responseCode: "4005202", responseMessage: "Missing Reference Number" },
        { status: 400 }
      );
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          ...(partnerRef ? [{ dokuPartnerRefNo: partnerRef }, { orderNumber: partnerRef }] : []),
          ...(dokuRef ? [{ dokuReferenceNo: dokuRef }] : []),
        ],
      },
      select: {
        id: true,
        orderNumber: true,
        paymentStatus: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { responseCode: "4045201", responseMessage: "Transaction Not Found" },
        { status: 404 }
      );
    }

    const isSuccess =
      latestStatus === "00" ||
      statusDesc.toLowerCase() === "success" ||
      statusDesc.toLowerCase() === "successful";

    // Idempotent update: only transition PENDING -> PAID once
    if (isSuccess && order.paymentStatus === "PENDING") {
      const parsedPaidAt = paidTimeRaw ? new Date(paidTimeRaw) : new Date();
      await prisma.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: "PAID",
          paidAt: Number.isNaN(parsedPaidAt.getTime()) ? new Date() : parsedPaidAt,
          ...(dokuRef ? { dokuReferenceNo: dokuRef } : {}),
          paymentGatewayRaw: rawBody,
        },
      });
    } else if (!isSuccess && order.paymentStatus === "PENDING") {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          paymentGatewayRaw: rawBody,
        },
      });
    }

    return NextResponse.json(
      {
        responseCode: "2005200",
        responseMessage: "Successful",
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("DOKU QRIS Webhook error:", err);
    return NextResponse.json(
      { responseCode: "5005200", responseMessage: "Internal Server Error" },
      { status: 500 }
    );
  }
}
