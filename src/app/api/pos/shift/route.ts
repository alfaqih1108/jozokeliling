import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getOperationalDateWib } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  const openShift = await prisma.shift.findFirst({
    where: { driverUserId: auth.session.userId, status: "OPEN" },
    include: {
      cart: true,
    },
    orderBy: { startedAt: "desc" },
  });

  if (!openShift) {
    return NextResponse.json({ shift: null });
  }

  const orderAgg = await prisma.order.groupBy({
    by: ["paymentMethod"],
    where: { shiftId: openShift.id, paymentStatus: "PAID" },
    _sum: { totalAmount: true },
    _count: { _all: true },
  });

  let qrisTotal = 0;
  let cashTotal = 0;
  let paidOrdersCount = 0;
  for (const row of orderAgg) {
    paidOrdersCount += row._count._all;
    if (row.paymentMethod === "QRIS") qrisTotal += row._sum.totalAmount ?? 0;
    else cashTotal += row._sum.totalAmount ?? 0;
  }

  return NextResponse.json({
    shift: {
      id: openShift.id,
      startedAt: openShift.startedAt,
      openingCash: openShift.openingCash,
      status: openShift.status,
      cart: openShift.cart,
      paidOrdersCount,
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

      if (
        body.openingCash === undefined ||
        body.openingCash === null ||
        String(body.openingCash).trim() === ""
      ) {
        return NextResponse.json(
          { error: "Modal kas awal wajib diisi manual sebelum memulai shift." },
          { status: 400 }
        );
      }

      const openingCash = Number(body.openingCash);
      if (!Number.isFinite(openingCash) || openingCash < 0) {
        return NextResponse.json(
          { error: "Nominal kas awal tidak valid." },
          { status: 400 }
        );
      }

      const shift = await prisma.shift.create({
        data: {
          driverUserId: auth.session.userId,
          cartId: auth.session.driverProfile?.cart?.id ?? null,
          openingCash: Math.round(openingCash),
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
      const effectiveCartId = openShift.cartId || auth.session.driverProfile?.cart?.id || null;

      const result = await prisma.$transaction(async (tx) => {
        // Auto-cancel any unpaid PENDING QRIS orders on this shift and restore reserved stock
        const pendingOrders = await tx.order.findMany({
          where: { shiftId: openShift.id, paymentStatus: "PENDING" },
          include: { items: true, driverProfile: true },
        });

        for (const pending of pendingOrders) {
          const cartId = pending.driverProfile.cartId || effectiveCartId;
          const stockDate = getOperationalDateWib(pending.createdAt);
          if (cartId) {
            for (const item of pending.items) {
              const vk = item.variantNotes?.split("•")[0]?.trim() || "ALL";
              let stockRow = await tx.cartDailyStock.findUnique({
                where: {
                  stockDate_cartId_productId_variantKey: {
                    stockDate,
                    cartId,
                    productId: item.productId,
                    variantKey: vk,
                  },
                },
              });
              if (!stockRow && vk !== "ALL") {
                stockRow = await tx.cartDailyStock.findUnique({
                  where: {
                    stockDate_cartId_productId_variantKey: {
                      stockDate,
                      cartId,
                      productId: item.productId,
                      variantKey: "ALL",
                    },
                  },
                });
              }
              if (stockRow) {
                await tx.cartDailyStock.update({
                  where: { id: stockRow.id },
                  data: {
                    remainingQty: Math.min(
                      stockRow.initialQty,
                      stockRow.remainingQty + item.quantity
                    ),
                  },
                });
              }
            }
          }

          await tx.order.update({
            where: { id: pending.id },
            data: { paymentStatus: "CANCELLED" },
          });
        }

        // Snapshot remaining stock that must be returned at shift close
        let returnedStockSnapshot: {
          productId: string;
          productName: string;
          category: string;
          variantKey: string;
          initialQty: number;
          soldQty: number;
          returnedQty: number;
        }[] = [];

        if (effectiveCartId) {
          const closeDateWib = getOperationalDateWib(new Date());
          const startDateWib = getOperationalDateWib(openShift.startedAt);

          let dailyRows = await tx.cartDailyStock.findMany({
            where: { stockDate: closeDateWib, cartId: effectiveCartId },
            include: { product: { select: { id: true, name: true, category: true, sortOrder: true } } },
            orderBy: [{ product: { sortOrder: "asc" } }, { variantKey: "asc" }],
          });

          if (dailyRows.length === 0 && startDateWib !== closeDateWib) {
            dailyRows = await tx.cartDailyStock.findMany({
              where: { stockDate: startDateWib, cartId: effectiveCartId },
              include: { product: { select: { id: true, name: true, category: true, sortOrder: true } } },
              orderBy: [{ product: { sortOrder: "asc" } }, { variantKey: "asc" }],
            });
          }

          returnedStockSnapshot = dailyRows.map((row) => ({
            productId: row.productId,
            productName: row.product.name,
            category: row.product.category,
            variantKey: row.variantKey,
            initialQty: row.initialQty,
            soldQty: Math.max(0, row.initialQty - row.remainingQty),
            returnedQty: row.remainingQty,
          }));
        }

        const closed = await tx.shift.update({
          where: { id: openShift.id },
          data: {
            status: "CLOSED",
            endedAt: new Date(),
            closingCashReported,
            returnedStockJson: JSON.stringify(returnedStockSnapshot),
            notes,
          },
        });

        return { closed, autoCancelledCount: pendingOrders.length };
      });

      return NextResponse.json({
        shift: result.closed,
        autoCancelledPendingOrders: result.autoCancelledCount,
      });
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
