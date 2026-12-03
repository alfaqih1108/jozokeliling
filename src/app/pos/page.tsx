import { DriverPosClient } from "@/components/pos/DriverPosClient";
import { getOperationalDateWib, getWibDayBounds } from "@/lib/format";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { listProductsLean } from "@/lib/product-query";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const session = await requirePagePermission(PERMISSIONS.POS_ACCESS);
  const driverProfileId = session.driverProfile?.id ?? "";
  const cartId = session.driverProfile?.cart?.id ?? "";
  const stockDate = getOperationalDateWib();
  const { startUtc: startOfDay, endUtc: endOfDay } = getWibDayBounds();

  const [products, openShift, rawOrders, stocks] = await Promise.all([
    listProductsLean(),
    prisma.shift.findFirst({
      where: { driverUserId: session.userId, status: "OPEN" },
      include: { cart: true },
      orderBy: { startedAt: "desc" },
    }),
    driverProfileId
      ? prisma.order.findMany({
          where: {
            driverProfileId,
            createdAt: { gte: startOfDay, lte: endOfDay },
          },
          select: {
            id: true,
            orderNumber: true,
            totalAmount: true,
            paymentMethod: true,
            paymentStatus: true,
            createdAt: true,
            items: {
              select: {
                id: true,
                productNameSnapshot: true,
                variantNotes: true,
                quantity: true,
                lineTotal: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    cartId
      ? prisma.cartDailyStock.findMany({
          where: { stockDate, cartId },
          select: {
            id: true,
            productId: true,
            variantKey: true,
            initialQty: true,
            remainingQty: true,
          },
        })
      : Promise.resolve([]),
  ]);

  let shiftSummary = null;
  if (openShift) {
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
    shiftSummary = {
      id: openShift.id,
      startedAt: openShift.startedAt.toISOString(),
      openingCash: openShift.openingCash,
      status: openShift.status,
      paidOrdersCount,
      qrisTotal,
      cashTotal,
      grandTotal: qrisTotal + cashTotal,
    };
  }

  return (
    <DriverPosClient
      session={session}
      initialBundle={{
        products,
        shift: shiftSummary,
        orders: rawOrders.map((o) => ({
          ...o,
          createdAt: o.createdAt.toISOString(),
        })),
        stocks,
      }}
    />
  );
}
