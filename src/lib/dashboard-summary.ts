import { prisma } from "@/lib/prisma";
import {
  formatShortDateWib,
  getOperationalDateWib,
  getWibDateWindow,
  getWibHour,
} from "@/lib/format";

export async function computeDashboardSummary(
  range: string = "7d",
  options?: { includeProfit?: boolean }
) {
  const includeProfit = Boolean(options?.includeProfit);
  const periodDays = range === "today" ? 1 : range === "30d" ? 30 : 7;
  const { startUtc, endUtc, todayStartUtc, dateKeys } = getWibDateWindow(periodDays);

  const [orders, drivers, openShifts, productHpps] = await Promise.all([
    prisma.order.findMany({
      where: {
        paymentStatus: "PAID",
        createdAt: { gte: startUtc, lte: endUtc },
      },
      select: {
        id: true,
        orderNumber: true,
        createdAt: true,
        totalAmount: true,
        paymentMethod: true,
        driverProfileId: true,
        qrisProfileId: true,
        items: {
          select: {
            productId: true,
            quantity: true,
            lineTotal: true,
            productNameSnapshot: true,
            unitHppSnapshot: true,
            lineHppSnapshot: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.driverProfile.findMany({
      select: {
        id: true,
        userId: true,
        driverCode: true,
        dailyTarget: true,
        user: { select: { id: true, fullName: true, username: true, status: true } },
        cart: { select: { cartCode: true, cartName: true } },
        qrisProfile: { select: { id: true, label: true, merchantName: true } },
      },
    }),
    prisma.shift.findMany({
      where: { status: "OPEN" },
      select: { driverUserId: true },
    }),
    includeProfit
      ? prisma.product.findMany({
          select: { id: true, totalHpp: true },
        })
      : Promise.resolve([]),
  ]);

  const fallbackHppByProduct = new Map(
    productHpps.map((p) => [p.id, p.totalHpp])
  );

  const activeShiftUserIds = new Set(openShifts.map((s) => s.driverUserId));

  let totalRevenue = 0;
  let totalHpp = 0;
  let qrisRevenue = 0;
  let cashRevenue = 0;
  let qrisCount = 0;
  let cashCount = 0;
  let totalCups = 0;

  const dailyMap = new Map<
    string,
    { dateKey: string; date: string; qris: number; cash: number; total: number; orders: number }
  >();
  for (const dk of dateKeys) {
    dailyMap.set(dk, {
      dateKey: dk,
      date: formatShortDateWib(new Date(`${dk}T12:00:00+07:00`)),
      qris: 0,
      cash: 0,
      total: 0,
      orders: 0,
    });
  }

  const hourlyMap = new Map<number, { hour: string; revenue: number; orders: number }>();
  for (let h = 6; h <= 21; h++) {
    hourlyMap.set(h, { hour: `${String(h).padStart(2, "0")}:00`, revenue: 0, orders: 0 });
  }

  const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
  const driverStatsMap = new Map<
    string,
    {
      driverProfileId: string;
      driverCode: string;
      fullName: string;
      cartCode: string;
      qrisLabel: string;
      qrisMerchant: string;
      dailyTarget: number;
      periodTarget: number;
      isShiftOpen: boolean;
      qrisRevenue: number;
      cashRevenue: number;
      totalRevenue: number;
      todayRevenue: number;
      orderCount: number;
      cupCount: number;
    }
  >();

  for (const d of drivers) {
    driverStatsMap.set(d.id, {
      driverProfileId: d.id,
      driverCode: d.driverCode,
      fullName: d.user.fullName,
      cartCode: d.cart?.cartCode ?? "-",
      qrisLabel: d.qrisProfile?.label ?? "Belum Ditautkan",
      qrisMerchant: d.qrisProfile?.merchantName ?? "-",
      dailyTarget: d.dailyTarget,
      periodTarget: d.dailyTarget * periodDays,
      isShiftOpen: activeShiftUserIds.has(d.userId),
      qrisRevenue: 0,
      cashRevenue: 0,
      totalRevenue: 0,
      todayRevenue: 0,
      orderCount: 0,
      cupCount: 0,
    });
  }

  for (const order of orders) {
    totalRevenue += order.totalAmount;
    if (order.paymentMethod === "QRIS") {
      qrisRevenue += order.totalAmount;
      qrisCount++;
    } else {
      cashRevenue += order.totalAmount;
      cashCount++;
    }

    const orderCups = order.items.reduce((s, item) => s + item.quantity, 0);
    totalCups += orderCups;

    const dateKey = getOperationalDateWib(order.createdAt);
    const dayEntry = dailyMap.get(dateKey) ?? {
      dateKey,
      date: formatShortDateWib(order.createdAt),
      qris: 0,
      cash: 0,
      total: 0,
      orders: 0,
    };
    if (order.paymentMethod === "QRIS") dayEntry.qris += order.totalAmount;
    else dayEntry.cash += order.totalAmount;
    dayEntry.total += order.totalAmount;
    dayEntry.orders += 1;
    dailyMap.set(dateKey, dayEntry);

    const hr = getWibHour(order.createdAt);
    const hrEntry = hourlyMap.get(hr) ?? {
      hour: `${String(hr).padStart(2, "0")}:00`,
      revenue: 0,
      orders: 0,
    };
    hrEntry.revenue += order.totalAmount;
    hrEntry.orders += 1;
    hourlyMap.set(hr, hrEntry);

    for (const item of order.items) {
      if (includeProfit) {
        const unitHpp =
          item.unitHppSnapshot !== null && item.unitHppSnapshot !== undefined
            ? item.unitHppSnapshot
            : fallbackHppByProduct.get(item.productId) ?? 0;
        const lineHpp =
          item.lineHppSnapshot !== null && item.lineHppSnapshot !== undefined
            ? item.lineHppSnapshot
            : unitHpp * item.quantity;
        totalHpp += lineHpp;
      }

      const pEntry = productMap.get(item.productNameSnapshot) ?? {
        name: item.productNameSnapshot,
        qty: 0,
        revenue: 0,
      };
      pEntry.qty += item.quantity;
      pEntry.revenue += item.lineTotal;
      productMap.set(item.productNameSnapshot, pEntry);
    }

    const drvStat = driverStatsMap.get(order.driverProfileId);
    if (drvStat) {
      if (order.paymentMethod === "QRIS") drvStat.qrisRevenue += order.totalAmount;
      else drvStat.cashRevenue += order.totalAmount;
      drvStat.totalRevenue += order.totalAmount;
      if (order.createdAt >= todayStartUtc) {
        drvStat.todayRevenue += order.totalAmount;
      }
      drvStat.orderCount += 1;
      drvStat.cupCount += orderCups;
    }
  }

  const totalOrders = orders.length;
  const averageOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

  const leaderboard = Array.from(driverStatsMap.values()).sort(
    (a, b) => b.totalRevenue - a.totalRevenue
  );

  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 8);

  const peakHours = Array.from(hourlyMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([, val]) => val);

  const dailyTrend = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, val]) => ({
      date: val.date,
      qris: val.qris,
      cash: val.cash,
      total: val.total,
      orders: val.orders,
    }));

  const recentOrders = [...orders]
    .reverse()
    .slice(0, 15)
    .map((o) => {
      const drv = driverStatsMap.get(o.driverProfileId);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        createdAt: o.createdAt.toISOString(),
        totalAmount: o.totalAmount,
        paymentMethod: o.paymentMethod,
        driverName: drv?.fullName ?? "-",
        driverCode: drv?.driverCode ?? "-",
        cartCode: drv?.cartCode ?? "-",
        qrisLabel: o.qrisProfileId ? drv?.qrisLabel ?? "-" : "-",
        itemsSummary: o.items
          .map((i) => `${i.quantity}x ${i.productNameSnapshot}`)
          .join(", "),
      };
    });

  const grossProfit = totalRevenue - totalHpp;
  const profitSummary = includeProfit
    ? {
        totalHpp,
        grossProfit,
        marginPercent:
          totalRevenue > 0
            ? Math.round((grossProfit / totalRevenue) * 1000) / 10
            : 0,
      }
    : null;

  return {
    periodDays,
    kpis: {
      totalRevenue,
      totalOrders,
      totalCups,
      averageOrderValue,
      qrisRevenue,
      cashRevenue,
      qrisCount,
      cashCount,
      activeDriversCount: activeShiftUserIds.size,
      totalDriversCount: drivers.length,
      profitSummary,
    },
    dailyTrend,
    peakHours,
    leaderboard,
    topProducts,
    recentOrders,
  };
}
