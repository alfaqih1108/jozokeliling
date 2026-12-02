import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  const openShift = await prisma.shift.findFirst({
    where: { driverUserId: auth.session.userId, status: "OPEN" },
    include: {
      cart: true,
      orders: {
        where: { paymentStatus: "PAID" },
        select: { totalAmount: true, paymentMethod: true },
      },
    },
    orderBy: { startedAt: "desc" },
  });

  if (!openShift) {
    return NextResponse.json({ shift: null });
  }

  const qrisTotal = openShift.orders
    .filter((o) => o.paymentMethod === "QRIS")
    .reduce((s, o) => s + o.totalAmount, 0);
  const cashTotal = openShift.orders
    .filter((o) => o.paymentMethod === "CASH")
    .reduce((s, o) => s + o.totalAmount, 0);

  return NextResponse.json({
    shift: {
      id: openShift.id,
      startedAt: openShift.startedAt,
      openingCash: openShift.openingCash,
      status: openShift.status,
      cart: openShift.cart,
      paidOrdersCount: openShift.orders.length,
      qrisTotal,
      cashTotal,
      grandTotal: qrisTotal + cashTotal,
    },
  });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const action = String(body.action ?? "OPEN");

    if (action === "OPEN") {
      const existing = await prisma.shift.findFirst({
        where: { driverUserId: auth.session.userId, status: "OPEN" },
      });
      if (existing) {
        return NextResponse.json({ shift: existing });
      }

      const openingCash = Number(body.openingCash ?? 0);
      const shift = await prisma.shift.create({
        data: {
          driverUserId: auth.session.userId,
          cartId: auth.session.driverProfile?.cart?.id ?? null,
          openingCash: Number.isNaN(openingCash) ? 0 : Math.round(openingCash),
          status: "OPEN",
        },
        include: { cart: true },
      });

      // Log initial GPS coordinate if provided on shift open
      if (
        typeof body.lat === "number" &&
        typeof body.lng === "number" &&
        auth.session.driverProfile?.cart?.id
      ) {
        await prisma.locationLog.create({
          data: {
            userId: auth.session.userId,
            cartId: auth.session.driverProfile.cart.id,
            shiftId: shift.id,
            source: "WEB_POS",
            latitude: body.lat,
            longitude: body.lng,
            accuracyMeters: typeof body.accuracy === "number" ? body.accuracy : null,
          },
        });
      }

      return NextResponse.json({ shift }, { status: 201 });
    }

    if (action === "CLOSE") {
      const openShift = await prisma.shift.findFirst({
        where: { driverUserId: auth.session.userId, status: "OPEN" },
      });
      if (!openShift) {
        return NextResponse.json(
          { error: "Tidak ada shift aktif untuk ditutup." },
          { status: 400 }
        );
      }

      const closingCashReported =
        body.closingCashReported !== undefined
          ? Math.round(Number(body.closingCashReported))
          : null;
      const notes = body.notes ? String(body.notes).trim() : null;

      const closed = await prisma.shift.update({
        where: { id: openShift.id },
        data: {
          status: "CLOSED",
          endedAt: new Date(),
          closingCashReported,
          notes,
        },
      });

      return NextResponse.json({ shift: closed });
    }

    return NextResponse.json({ error: "Aksi shift tidak dikenal." }, { status: 400 });
  } catch (err) {
    console.error("Shift action error:", err);
    return NextResponse.json(
      { error: "Gagal memproses status shift." },
      { status: 500 }
    );
  }
}
