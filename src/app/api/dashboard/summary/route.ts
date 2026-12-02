import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePermission([
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.FINANCE_VIEW,
  ]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const range = searchParams.get("range") || "7d"; // today, 7d, 30d

  const now = new Date();
  const startDate = new Date(now);
  if (range === "today") {
    startDate.setHours(0, 0, 0, 0);
  } else if (range === "30d") {
    startDate.setDate(startDate.getDate() - 29);
    startDate.setHours(0, 0, 0, 0);
  } else {
    startDate.setDate(startDate.getDate() - 6);
    startDate.setHours(0, 0, 0, 0);
  }

  const [orders, drivers, openShifts] = await Promise.all([
    prisma.order.findMany({
      where: {
        paymentStatus: "PAID",
        createdAt: { gte: startDate },
      },
      include: {
        items: true,
        driverProfile: {
          include: {
            user: { select: { id: true, fullName: true, username: true, status: true } },
            cart: { select: { cartCode: true, cartName: true } },
            qrisProfile: { select: { id: true, label: true, merchantName: true } },
          },
        },
        qrisProfile: { select: { id: true, label: true, merchantName: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.driverProfile.findMany({
      include: {
        user: { select: { id: true, fullName: true, username: true, status: true } },
        cart: { select: { cartCode: true, cartName: true } },
        qrisProfile: { select: { id: true, label: true, merchantName: true } },
      },
    }),
    prisma.shift.findMany({
      where: { status: "OPEN" },
      select: { driverUserId: true },
    }),
  ]);

  const activeShiftUserIds = new Set(openShifts.map((s) => s.driverUserId));

  let totalRevenue = 0;
  let qrisRevenue = 0;
  let cashRevenue = 0;
  let qrisCount = 0;
  let cashCount = 0;
  let totalCups = 0;

  const dailyMap = new Map<string, { date: string; qris: number; cash: number; total: number; orders: number }>();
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
      isShiftOpen: boolean;
      qrisRevenue: number;
      cashRevenue: number;
      totalRevenue: number;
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
      isShiftOpen: activeShiftUserIds.has(d.userId),
      qrisRevenue: 0,
      cashRevenue: 0,
      totalRevenue: 0,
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

    const dayKey = new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
    }).format(order.createdAt);
    const dayEntry = dailyMap.get(dayKey) ?? {
      date: dayKey,
      qris: 0,
      cash: 0,
      total: 0,
      orders: 0,
    };
    if (order.paymentMethod === "QRIS") dayEntry.qris += order.totalAmount;
    else dayEntry.cash += order.totalAmount;
    dayEntry.total += order.totalAmount;
    dayEntry.orders += 1;
    dailyMap.set(dayKey, dayEntry);

    const hr = order.createdAt.getHours();
    const hrEntry = hourlyMap.get(hr) ?? {
      hour: `${String(hr).padStart(2, "0")}:00`,
      revenue: 0,
      orders: 0,
    };
    hrEntry.revenue += order.totalAmount;
    hrEntry.orders += 1;
    hourlyMap.set(hr, hrEntry);

    for (const item of order.items) {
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
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 8);

  const recentOrders = [...orders]
    .reverse()
    .slice(0, 15)
    .map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      createdAt: o.createdAt,
      totalAmount: o.totalAmount,
      paymentMethod: o.paymentMethod,
      driverName: o.driverProfile.user.fullName,
      driverCode: o.driverProfile.driverCode,
      cartCode: o.driverProfile.cart?.cartCode ?? "-",
      qrisLabel: o.qrisProfile?.label ?? "-",
      itemsSummary: o.items.map((i) => `${i.quantity}x ${i.productNameSnapshot}`).join(", "),
    }));

  return NextResponse.json({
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
    },
    dailyTrend: Array.from(dailyMap.values()),
    peakHours: Array.from(hourlyMap.values()),
    leaderboard,
    topProducts,
    recentOrders,
  });
}
