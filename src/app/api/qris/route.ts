import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { buildSampleEmvcoQris, validateQrisPayload } from "@/lib/qris";
import { getWibDayBounds } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePermission([
    PERMISSIONS.QRIS_MANAGE,
    PERMISSIONS.FINANCE_VIEW,
  ]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date");
  const { dateStr, startUtc, endUtc } = getWibDayBounds(dateParam || undefined);

  const qrisProfiles = await prisma.qrisProfile.findMany({
    orderBy: { label: "asc" },
    include: {
      driverProfile: {
        include: {
          user: { select: { id: true, username: true, fullName: true, status: true } },
          cart: { select: { cartCode: true, cartName: true } },
        },
      },
      orders: {
        where: { paymentMethod: "QRIS", paymentStatus: "PAID" },
        select: { totalAmount: true, createdAt: true },
      },
    },
  });

  const drivers = await prisma.driverProfile.findMany({
    orderBy: { driverCode: "asc" },
    include: {
      user: { select: { id: true, username: true, fullName: true, status: true } },
      cart: { select: { cartCode: true, cartName: true } },
      qrisProfile: { select: { id: true, label: true, merchantName: true } },
    },
  });

  const editLogs = await prisma.auditLog.findMany({
    where: {
      targetType: { in: ["QRIS_PROFILE", "DRIVER_PROFILE"] },
      action: { in: ["CREATE_QRIS", "UPDATE_QRIS", "ASSIGN_QRIS"] },
    },
    include: {
      actorUser: { select: { fullName: true, username: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return NextResponse.json({
    selectedDate: dateStr,
    qrisProfiles: qrisProfiles.map((q) => {
      const dailyOrders = q.orders.filter(
        (o) => o.createdAt >= startUtc && o.createdAt <= endUtc
      );
      return {
        ...q,
        dailyPaidAmount: dailyOrders.reduce((sum, o) => sum + o.totalAmount, 0),
        dailyPaidCount: dailyOrders.length,
        totalPaidAmount: q.orders.reduce((sum, o) => sum + o.totalAmount, 0),
        totalPaidCount: q.orders.length,
      };
    }),
    drivers,
    editLogs,
  });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.QRIS_MANAGE);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const label = String(body.label ?? "").trim().toUpperCase();
    const merchantName = String(body.merchantName ?? "").trim();
    const nmid = body.nmid ? String(body.nmid).trim() : null;
    const mode = String(body.mode ?? "EMVCO_PAYLOAD");
    let qrisStaticPayload = body.qrisStaticPayload
      ? String(body.qrisStaticPayload).trim()
      : null;
    const qrisImageUrl = body.qrisImageUrl
      ? String(body.qrisImageUrl).trim()
      : null;

    if (!label || !merchantName) {
      return NextResponse.json(
        { error: "Label QRIS dan Nama Merchant wajib diisi." },
        { status: 400 }
      );
    }

    if (mode === "EMVCO_PAYLOAD") {
      if (!qrisStaticPayload) {
        // Generate valid EMVCo payload template if user requests auto-template
        qrisStaticPayload = buildSampleEmvcoQris({
          merchantName,
          nmid: nmid || String(Date.now()).slice(-8),
        });
      } else {
        const validation = validateQrisPayload(qrisStaticPayload);
        if (!validation.valid) {
          return NextResponse.json(
            { error: `Payload QRIS EMVCo tidak valid: ${validation.error}` },
            { status: 400 }
          );
        }
      }
    } else if (mode === "IMAGE_STATIC" && !qrisImageUrl) {
      return NextResponse.json(
        { error: "URL / gambar QRIS statis wajib diisi untuk mode gambar." },
        { status: 400 }
      );
    }

    const exists = await prisma.qrisProfile.findUnique({ where: { label } });
    if (exists) {
      return NextResponse.json(
        { error: `Label QRIS "${label}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const created = await prisma.qrisProfile.create({
      data: {
        label,
        merchantName,
        nmid,
        qrisStaticPayload,
        qrisImageUrl,
        mode,
        isActive: true,
        lastEditedByName: auth.session.fullName,
        lastEditedAt: new Date(),
        lastEditNote: "Pembuatan profil QRIS baru",
      },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: auth.session.userId,
        action: "CREATE_QRIS",
        targetType: "QRIS_PROFILE",
        targetId: created.id,
        details: `Menambahkan QRIS ${created.label} (${created.merchantName})`,
      },
    });

    return NextResponse.json({ qrisProfile: created }, { status: 201 });
  } catch (err) {
    console.error("Create QRIS error:", err);
    return NextResponse.json(
      { error: "Gagal menambahkan profil QRIS." },
      { status: 500 }
    );
  }
}
