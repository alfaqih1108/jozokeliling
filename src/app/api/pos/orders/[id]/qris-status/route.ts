import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { isDokuSnapConfigured, queryDokuQrisStatus } from "@/lib/doku-snap";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const driverProfile = auth.session.driverProfile;

  const order = await prisma.order.findUnique({
    where: { id },
    select: {
      id: true,
      orderNumber: true,
      driverProfileId: true,
      totalAmount: true,
      paymentMethod: true,
      paymentStatus: true,
      qrisProvider: true,
      dokuReferenceNo: true,
      dokuPartnerRefNo: true,
      dokuExpiresAt: true,
      paidAt: true,
    },
  });

  if (!order) {
    return NextResponse.json(
      { error: "Pesanan tidak ditemukan." },
      { status: 404 }
    );
  }

  if (driverProfile && order.driverProfileId !== driverProfile.id) {
    return NextResponse.json(
      { error: "Akses pesanan tidak sesuai driver." },
      { status: 403 }
    );
  }

  // If already PAID (e.g. via DOKU Webhook) or CANCELLED, return immediately
  if (order.paymentStatus !== "PENDING") {
    return NextResponse.json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      paymentStatus: order.paymentStatus,
      qrisProvider: order.qrisProvider,
      paidAt: order.paidAt,
    });
  }

  const { searchParams } = new URL(request.url);
  const checkGateway = searchParams.get("checkGateway") === "1";

  // Fallback inquiry to DOKU API if webhook hasn't arrived yet
  if (
    checkGateway &&
    order.qrisProvider === "DOKU_SNAP" &&
    isDokuSnapConfigured()
  ) {
    try {
      const gatewayResult = await queryDokuQrisStatus({
        referenceNo: order.dokuReferenceNo,
        partnerReferenceNo: order.dokuPartnerRefNo || order.orderNumber,
      });

      if (gatewayResult.isPaid) {
        const paidAt = gatewayResult.paidTime
          ? new Date(gatewayResult.paidTime)
          : new Date();
        const updated = await prisma.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: "PAID",
            paidAt: Number.isNaN(paidAt.getTime()) ? new Date() : paidAt,
            paymentGatewayRaw: JSON.stringify(gatewayResult.raw),
          },
          select: {
            id: true,
            orderNumber: true,
            paymentStatus: true,
            qrisProvider: true,
            paidAt: true,
          },
        });

        return NextResponse.json({
          orderId: updated.id,
          orderNumber: updated.orderNumber,
          paymentStatus: updated.paymentStatus,
          qrisProvider: updated.qrisProvider,
          paidAt: updated.paidAt,
          verifiedBy: "DOKU_QUERY",
        });
      }

      return NextResponse.json({
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentStatus: "PENDING",
        qrisProvider: order.qrisProvider,
        gatewayStatus: gatewayResult.latestTransactionStatus,
        gatewayDesc: gatewayResult.transactionStatusDesc,
      });
    } catch (err) {
      console.error("DOKU QRIS query fallback error:", err);
      // Do not fail polling if DOKU inquiry temporarily hiccups
    }
  }

  return NextResponse.json({
    orderId: order.id,
    orderNumber: order.orderNumber,
    paymentStatus: order.paymentStatus,
    qrisProvider: order.qrisProvider,
    dokuExpiresAt: order.dokuExpiresAt,
  });
}
