import { prisma } from "./prisma";
import {
  formatShortDateWib,
  getOperationalDateWib,
  getWibDateWindow,
  getWibDayBounds,
} from "./format";
import {
  calcMarginPercent,
  type DailyProfitPointDto,
  type DriverProfitBreakdownDto,
  type ProductHppCatalogDto,
  type ProductProfitBreakdownDto,
  type ProfitAnalyticsDashboardData,
  type ProfitPeriodMode,
} from "./profit-shared";

const DAY_MS = 24 * 60 * 60 * 1000;

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

interface ResolvedWibPeriod {
  mode: ProfitPeriodMode;
  label: string;
  fromDate: string;
  toDate: string;
  monthKey: string;
  startUtc: Date;
  endUtc: Date;
  dateKeys: string[];
}

function buildDateKeysRange(fromDate: string, toDate: string): string[] {
  const startNoon = new Date(`${fromDate}T12:00:00+07:00`);
  const endNoon = new Date(`${toDate}T12:00:00+07:00`);
  const keys: string[] = [];
  // Cap pre-seeded daily buckets at 366 days to protect memory on huge custom spans
  const maxDays = 366;
  let cursor = startNoon.getTime();
  let guard = 0;
  while (cursor <= endNoon.getTime() && guard < maxDays) {
    keys.push(getOperationalDateWib(new Date(cursor)));
    cursor += DAY_MS;
    guard++;
  }
  return keys;
}

export function resolveProfitWibPeriod(params?: {
  mode?: string | null;
  month?: string | null;
  from?: string | null;
  to?: string | null;
}): ResolvedWibPeriod {
  const now = new Date();
  const todayWib = getOperationalDateWib(now);
  const defaultMonthKey = todayWib.slice(0, 7); // YYYY-MM

  const rawMode = (params?.mode || "7d").trim();
  const mode: ProfitPeriodMode =
    rawMode === "today" ||
    rawMode === "7d" ||
    rawMode === "30d" ||
    rawMode === "month" ||
    rawMode === "custom"
      ? rawMode
      : "7d";

  if (mode === "today") {
    const bounds = getWibDayBounds(todayWib);
    return {
      mode,
      label: `Hari Ini (${formatShortDateWib(new Date(`${todayWib}T12:00:00+07:00`))})`,
      fromDate: todayWib,
      toDate: todayWib,
      monthKey: defaultMonthKey,
      startUtc: bounds.startUtc,
      endUtc: bounds.endUtc,
      dateKeys: [todayWib],
    };
  }

  if (mode === "30d") {
    const win = getWibDateWindow(30, now);
    const fromDate = win.dateKeys[0] || todayWib;
    const toDate = win.dateKeys[win.dateKeys.length - 1] || todayWib;
    return {
      mode,
      label: "30 Hari Terakhir",
      fromDate,
      toDate,
      monthKey: defaultMonthKey,
      startUtc: win.startUtc,
      endUtc: win.endUtc,
      dateKeys: win.dateKeys,
    };
  }

  if (mode === "month") {
    const validMonth =
      params?.month && /^\d{4}-\d{2}$/.test(params.month.trim())
        ? params.month.trim()
        : defaultMonthKey;
    const [yearStr, monthStr] = validMonth.split("-");
    const year = Number.parseInt(yearStr, 10);
    const monthNum = Number.parseInt(monthStr, 10); // 1-12
    const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();

    const fromDate = `${validMonth}-01`;
    const toDate = `${validMonth}-${String(lastDay).padStart(2, "0")}`;
    const startUtc = new Date(`${fromDate}T00:00:00.000+07:00`);
    const endUtc = new Date(`${toDate}T23:59:59.999+07:00`);
    const monthName = MONTH_NAMES_ID[Math.max(0, Math.min(11, monthNum - 1))];

    return {
      mode,
      label: `Bulan ${monthName} ${year}`,
      fromDate,
      toDate,
      monthKey: validMonth,
      startUtc,
      endUtc,
      dateKeys: buildDateKeysRange(fromDate, toDate),
    };
  }

  if (mode === "custom") {
    const validFrom =
      params?.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from.trim())
        ? params.from.trim()
        : todayWib;
    const validTo =
      params?.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to.trim())
        ? params.to.trim()
        : todayWib;

    const [fromDate, toDate] =
      validFrom <= validTo ? [validFrom, validTo] : [validTo, validFrom];

    const startUtc = new Date(`${fromDate}T00:00:00.000+07:00`);
    const endUtc = new Date(`${toDate}T23:59:59.999+07:00`);

    return {
      mode,
      label: `${formatShortDateWib(
        new Date(`${fromDate}T12:00:00+07:00`)
      )} – ${formatShortDateWib(new Date(`${toDate}T12:00:00+07:00`))}`,
      fromDate,
      toDate,
      monthKey: fromDate.slice(0, 7),
      startUtc,
      endUtc,
      dateKeys: buildDateKeysRange(fromDate, toDate),
    };
  }

  // Default: 7d (1 Minggu)
  const win = getWibDateWindow(7, now);
  const fromDate = win.dateKeys[0] || todayWib;
  const toDate = win.dateKeys[win.dateKeys.length - 1] || todayWib;
  return {
    mode: "7d",
    label: "1 Minggu Terakhir (7 Hari)",
    fromDate,
    toDate,
    monthKey: defaultMonthKey,
    startUtc: win.startUtc,
    endUtc: win.endUtc,
    dateKeys: win.dateKeys,
  };
}

interface LeanProductHppRow {
  id: string;
  name: string;
  category: string;
  price: number;
  totalHpp: number;
  hppUpdatedAt: Date | null;
  isAvailable: boolean;
  sortOrder: number;
  imageUrl: string;
}

export async function getProfitAnalyticsData(params?: {
  mode?: string | null;
  month?: string | null;
  from?: string | null;
  to?: string | null;
}): Promise<ProfitAnalyticsDashboardData> {
  const period = resolveProfitWibPeriod(params);

  // Project imageUrl inside Postgres to avoid transferring Base64 blobs over Supabase DB egress
  const [productsRaw, costItemsRaw, orders, drivers] = await Promise.all([
    prisma.$queryRaw<LeanProductHppRow[]>`
      SELECT
        "id",
        "name",
        "category",
        "price",
        "totalHpp",
        "hppUpdatedAt",
        "isAvailable",
        "sortOrder",
        CASE
          WHEN "imageUrl" LIKE 'data:%'
            THEN '/api/images/product/' || "id" || '?v=' || FLOOR(EXTRACT(EPOCH FROM "updatedAt") * 1000)::bigint::text
          ELSE "imageUrl"
        END AS "imageUrl"
      FROM "Product"
      WHERE "isArchived" = false
      ORDER BY "sortOrder" ASC, "name" ASC
    `,
    prisma.productCostItem.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.order.findMany({
      where: {
        paymentStatus: "PAID",
        createdAt: { gte: period.startUtc, lte: period.endUtc },
      },
      select: {
        id: true,
        createdAt: true,
        totalAmount: true,
        paymentMethod: true,
        driverProfileId: true,
        items: {
          select: {
            productId: true,
            productNameSnapshot: true,
            quantity: true,
            unitPrice: true,
            lineTotal: true,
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
        driverCode: true,
        user: { select: { fullName: true } },
        cart: { select: { cartCode: true } },
      },
    }),
  ]);

  const costItemsByProduct = new Map<string, typeof costItemsRaw>();
  for (const ci of costItemsRaw) {
    const arr = costItemsByProduct.get(ci.productId) || [];
    arr.push(ci);
    costItemsByProduct.set(ci.productId, arr);
  }

  const productCurrentMap = new Map<string, LeanProductHppRow>();
  let configuredProductsCount = 0;

  const productsCatalog: ProductHppCatalogDto[] = productsRaw.map((p) => {
    productCurrentMap.set(p.id, p);
    const items = (costItemsByProduct.get(p.id) || []).map((ci) => ({
      id: ci.id,
      itemName: ci.itemName,
      specNote: ci.specNote,
      costAmount: ci.costAmount,
      sortOrder: ci.sortOrder,
    }));
    const computedHpp =
      items.length > 0
        ? items.reduce((sum, x) => sum + x.costAmount, 0)
        : p.totalHpp;
    if (computedHpp > 0 || items.length > 0) {
      configuredProductsCount += 1;
    }
    const unitProfit = p.price - computedHpp;
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      totalHpp: computedHpp,
      unitProfit,
      marginPct: calcMarginPercent(unitProfit, p.price),
      isAvailable: p.isAvailable,
      imageUrl: p.imageUrl,
      hppUpdatedAt: p.hppUpdatedAt ? new Date(p.hppUpdatedAt).toISOString() : null,
      costItems: items,
    };
  });

  const catalogHppById = new Map<string, number>(
    productsCatalog.map((p) => [p.id, p.totalHpp])
  );

  // Initialize daily trend buckets
  const dailyMap = new Map<string, DailyProfitPointDto>();
  for (const dk of period.dateKeys) {
    dailyMap.set(dk, {
      dateKey: dk,
      label: formatShortDateWib(new Date(`${dk}T12:00:00+07:00`)),
      revenue: 0,
      hpp: 0,
      profit: 0,
      marginPct: 0,
      orders: 0,
      qty: 0,
    });
  }

  // Initialize product breakdown map
  const prodStatsMap = new Map<string, ProductProfitBreakdownDto>();
  for (const p of productsCatalog) {
    prodStatsMap.set(p.id, {
      productId: p.id,
      productName: p.name,
      category: p.category,
      unitPrice: p.price,
      currentUnitHpp: p.totalHpp,
      qtySold: 0,
      revenue: 0,
      totalHpp: 0,
      grossProfit: 0,
      marginPct: 0,
    });
  }

  // Initialize driver breakdown map
  const driverStatsMap = new Map<string, DriverProfitBreakdownDto>();
  for (const d of drivers) {
    driverStatsMap.set(d.id, {
      driverProfileId: d.id,
      driverCode: d.driverCode,
      fullName: d.user.fullName,
      cartCode: d.cart?.cartCode ?? "-",
      ordersCount: 0,
      qtySold: 0,
      revenue: 0,
      totalHpp: 0,
      grossProfit: 0,
      marginPct: 0,
    });
  }

  let totalRevenue = 0;
  let totalHpp = 0;
  let qrisRevenue = 0;
  let cashRevenue = 0;
  let totalItemsSold = 0;

  for (const order of orders) {
    totalRevenue += order.totalAmount;
    if (order.paymentMethod === "QRIS") {
      qrisRevenue += order.totalAmount;
    } else {
      cashRevenue += order.totalAmount;
    }

    let orderHpp = 0;
    let orderQty = 0;

    for (const item of order.items) {
      const fallbackUnitHpp = catalogHppById.get(item.productId) ?? 0;
      const unitHpp =
        item.unitHppSnapshot !== null && item.unitHppSnapshot !== undefined
          ? item.unitHppSnapshot
          : fallbackUnitHpp;
      const lineHpp =
        item.lineHppSnapshot !== null && item.lineHppSnapshot !== undefined
          ? item.lineHppSnapshot
          : unitHpp * item.quantity;

      orderHpp += lineHpp;
      orderQty += item.quantity;
      totalItemsSold += item.quantity;

      const existingProd = prodStatsMap.get(item.productId) ?? {
        productId: item.productId,
        productName: item.productNameSnapshot,
        category: productCurrentMap.get(item.productId)?.category ?? "Menu",
        unitPrice: item.unitPrice,
        currentUnitHpp: fallbackUnitHpp,
        qtySold: 0,
        revenue: 0,
        totalHpp: 0,
        grossProfit: 0,
        marginPct: 0,
      };
      existingProd.qtySold += item.quantity;
      existingProd.revenue += item.lineTotal;
      existingProd.totalHpp += lineHpp;
      existingProd.grossProfit = existingProd.revenue - existingProd.totalHpp;
      prodStatsMap.set(item.productId, existingProd);
    }

    totalHpp += orderHpp;

    const dateKey = getOperationalDateWib(order.createdAt);
    const dayPoint = dailyMap.get(dateKey) ?? {
      dateKey,
      label: formatShortDateWib(order.createdAt),
      revenue: 0,
      hpp: 0,
      profit: 0,
      marginPct: 0,
      orders: 0,
      qty: 0,
    };
    dayPoint.revenue += order.totalAmount;
    dayPoint.hpp += orderHpp;
    dayPoint.profit = dayPoint.revenue - dayPoint.hpp;
    dayPoint.orders += 1;
    dayPoint.qty += orderQty;
    dailyMap.set(dateKey, dayPoint);

    const drv = driverStatsMap.get(order.driverProfileId);
    if (drv) {
      drv.ordersCount += 1;
      drv.qtySold += orderQty;
      drv.revenue += order.totalAmount;
      drv.totalHpp += orderHpp;
      drv.grossProfit = drv.revenue - drv.totalHpp;
    }
  }

  const grossProfit = totalRevenue - totalHpp;
  const marginPercent = calcMarginPercent(grossProfit, totalRevenue);
  const totalOrders = orders.length;

  const dailyTrend = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, d]) => ({
      ...d,
      marginPct: calcMarginPercent(d.profit, d.revenue),
    }));

  const productBreakdown = Array.from(prodStatsMap.values())
    .map((p) => ({
      ...p,
      grossProfit: p.revenue - p.totalHpp,
      marginPct: calcMarginPercent(p.revenue - p.totalHpp, p.revenue),
    }))
    .sort((a, b) => b.grossProfit - a.grossProfit || b.qtySold - a.qtySold);

  const driverBreakdown = Array.from(driverStatsMap.values())
    .map((d) => ({
      ...d,
      grossProfit: d.revenue - d.totalHpp,
      marginPct: calcMarginPercent(d.revenue - d.totalHpp, d.revenue),
    }))
    .sort((a, b) => b.grossProfit - a.grossProfit || b.revenue - a.revenue);

  return {
    period: {
      mode: period.mode,
      label: period.label,
      fromDate: period.fromDate,
      toDate: period.toDate,
      monthKey: period.monthKey,
      dayCount: Math.max(1, dailyTrend.length),
    },
    kpis: {
      totalRevenue,
      totalHpp,
      grossProfit,
      marginPercent,
      totalOrders,
      totalItemsSold,
      qrisRevenue,
      cashRevenue,
      avgProfitPerOrder:
        totalOrders > 0 ? Math.round(grossProfit / totalOrders) : 0,
      avgProfitPerItem:
        totalItemsSold > 0 ? Math.round(grossProfit / totalItemsSold) : 0,
      configuredProductsCount,
      totalProductsCount: productsCatalog.length,
    },
    dailyTrend,
    productBreakdown,
    driverBreakdown,
    productsCatalog,
  };
}
