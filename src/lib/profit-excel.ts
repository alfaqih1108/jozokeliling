import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { prisma } from "./prisma";
import {
  formatDateTimeId,
  formatRupiah,
  formatShortDateWib,
  getOperationalDateWib,
  getWibHour,
} from "./format";
import { calcMarginPercent } from "./profit-shared";
import { resolveProfitWibPeriod } from "./profit";

// JOZO System Brand Color Palette (ARGB)
const COLORS = {
  NAVY: "FF183D5D",
  NAVY_DARK: "FF0F293A",
  NAVY_SOFT: "FFEAF1F8",
  RED: "FFC22026",
  RED_SOFT: "FFFEF2F2",
  EMERALD: "FF047857",
  EMERALD_SOFT: "FFECFDF5",
  CREAM: "FFF7F4ED",
  WHITE: "FFFFFFFF",
  SLATE_50: "FFF8FAFC",
  SLATE_100: "FFF1F5F9",
  SLATE_200: "FFE2E8F0",
  SLATE_300: "FFCBD5E1",
  SLATE_500: "FF64748B",
  SLATE_700: "FF334155",
  SLATE_900: "FF0F172A",
  GOLD_TEXT: "FFFDE68A",
  MINT_TEXT: "FFA7F3D0",
} as const;

const IDR_FORMAT = '"Rp "#,##0;-"Rp "#,##0;"Rp "0';
const INT_FORMAT = "#,##0";
const PCT_FORMAT = "0.0%";

const DAY_NAMES_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

function getIndonesianDayName(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00+07:00`);
  return DAY_NAMES_ID[d.getUTCDay()] || "-";
}

function makeVisualBar(value: number, maxValue: number, width = 14): string {
  if (maxValue <= 0 || value <= 0) return "░".repeat(width);
  const filled = Math.max(
    1,
    Math.min(width, Math.round((value / maxValue) * width))
  );
  return "█".repeat(filled) + "░".repeat(width - filled);
}

function solidFill(argb: string): ExcelJS.Fill {
  return {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb },
  };
}

function thinBorder(argb: string = COLORS.SLATE_200): Partial<ExcelJS.Borders> {
  return {
    top: { style: "thin", color: { argb } },
    left: { style: "thin", color: { argb } },
    bottom: { style: "thin", color: { argb } },
    right: { style: "thin", color: { argb } },
  };
}

export async function generateProfitExcelWorkbook(params: {
  mode?: string | null;
  month?: string | null;
  from?: string | null;
  to?: string | null;
  actorName: string;
}): Promise<{ buffer: Buffer; filename: string }> {
  const period = resolveProfitWibPeriod(params);
  const printedAtStr = formatDateTimeId(new Date());

  // Fetch comprehensive data (Orders + Items + Driver + Cart + QRIS + Product + Cost Items)
  const [productsRaw, costItemsRaw, orders, drivers] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        category: true,
        price: true,
        totalHpp: true,
        isAvailable: true,
        sortOrder: true,
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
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
        orderNumber: true,
        createdAt: true,
        paidAt: true,
        subtotal: true,
        discount: true,
        totalAmount: true,
        paymentMethod: true,
        driverProfileId: true,
        qrisProfile: {
          select: {
            label: true,
            merchantName: true,
          },
        },
        driverProfile: {
          select: {
            id: true,
            driverCode: true,
            assignedArea: true,
            dailyTarget: true,
            user: { select: { fullName: true } },
            cart: { select: { cartCode: true, cartName: true } },
            qrisProfile: { select: { label: true } },
          },
        },
        items: {
          select: {
            id: true,
            productId: true,
            productNameSnapshot: true,
            variantNotes: true,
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
        assignedArea: true,
        dailyTarget: true,
        user: { select: { fullName: true } },
        cart: { select: { cartCode: true } },
        qrisProfile: { select: { label: true } },
      },
      orderBy: { driverCode: "asc" },
    }),
  ]);

  const costItemsByProduct = new Map<string, typeof costItemsRaw>();
  for (const ci of costItemsRaw) {
    const list = costItemsByProduct.get(ci.productId) || [];
    list.push(ci);
    costItemsByProduct.set(ci.productId, list);
  }

  const productMetaMap = new Map<
    string,
    {
      id: string;
      name: string;
      category: string;
      price: number;
      totalHpp: number;
      isAvailable: boolean;
      costItems: typeof costItemsRaw;
    }
  >();

  let configuredProductsCount = 0;
  for (const p of productsRaw) {
    const items = costItemsByProduct.get(p.id) || [];
    const computedHpp =
      items.length > 0
        ? items.reduce((s, c) => s + c.costAmount, 0)
        : p.totalHpp;
    if (computedHpp > 0 || items.length > 0) configuredProductsCount++;
    productMetaMap.set(p.id, {
      id: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      totalHpp: computedHpp,
      isAvailable: p.isAvailable,
      costItems: items,
    });
  }

  // Daily aggregation
  const dailyMap = new Map<
    string,
    {
      dateKey: string;
      shortLabel: string;
      dayName: string;
      orders: number;
      qty: number;
      qrisRev: number;
      cashRev: number;
      revenue: number;
      hpp: number;
      profit: number;
    }
  >();
  for (const dk of period.dateKeys) {
    dailyMap.set(dk, {
      dateKey: dk,
      shortLabel: formatShortDateWib(new Date(`${dk}T12:00:00+07:00`)),
      dayName: getIndonesianDayName(dk),
      orders: 0,
      qty: 0,
      qrisRev: 0,
      cashRev: 0,
      revenue: 0,
      hpp: 0,
      profit: 0,
    });
  }

  // Product aggregation
  const prodAggMap = new Map<
    string,
    {
      productId: string;
      name: string;
      category: string;
      unitPrice: number;
      unitHpp: number;
      qtySold: number;
      revenue: number;
      hpp: number;
      profit: number;
    }
  >();
  for (const p of productMetaMap.values()) {
    prodAggMap.set(p.id, {
      productId: p.id,
      name: p.name,
      category: p.category,
      unitPrice: p.price,
      unitHpp: p.totalHpp,
      qtySold: 0,
      revenue: 0,
      hpp: 0,
      profit: 0,
    });
  }

  // Driver aggregation
  const driverAggMap = new Map<
    string,
    {
      driverProfileId: string;
      driverCode: string;
      fullName: string;
      cartCode: string;
      qrisLabel: string;
      ordersCount: number;
      qtySold: number;
      qrisRev: number;
      cashRev: number;
      revenue: number;
      hpp: number;
      profit: number;
    }
  >();
  for (const d of drivers) {
    driverAggMap.set(d.id, {
      driverProfileId: d.id,
      driverCode: d.driverCode,
      fullName: d.user.fullName,
      cartCode: d.cart?.cartCode || "-",
      qrisLabel: d.qrisProfile?.label || "-",
      ordersCount: 0,
      qtySold: 0,
      qrisRev: 0,
      cashRev: 0,
      revenue: 0,
      hpp: 0,
      profit: 0,
    });
  }

  // Flat line-items for Sheet 2
  interface FlatExportOrderLine {
    occurredWib: string;
    dateWib: string;
    hourWib: string;
    orderNumber: string;
    driverCode: string;
    driverName: string;
    cartCode: string;
    area: string;
    qrisLabel: string;
    paymentMethod: string;
    productName: string;
    category: string;
    variantNotes: string;
    qty: number;
    unitPrice: number;
    unitHpp: number;
    lineRevenue: number;
    lineHpp: number;
    lineProfit: number;
  }
  const flatLines: FlatExportOrderLine[] = [];

  let totalRevenue = 0;
  let totalHpp = 0;
  let qrisRevenue = 0;
  let cashRevenue = 0;
  let qrisOrdersCount = 0;
  let cashOrdersCount = 0;
  let totalItemsSold = 0;

  for (const order of orders) {
    totalRevenue += order.totalAmount;
    const isQris = order.paymentMethod === "QRIS";
    if (isQris) {
      qrisRevenue += order.totalAmount;
      qrisOrdersCount++;
    } else {
      cashRevenue += order.totalAmount;
      cashOrdersCount++;
    }

    const dateKey = getOperationalDateWib(order.createdAt);
    const hr = getWibHour(order.createdAt);
    const hourStr = `${String(hr).padStart(2, "0")}:00`;
    const timeStr = formatDateTimeId(order.createdAt);

    let orderHpp = 0;
    let orderQty = 0;

    for (const item of order.items) {
      const prodMeta = productMetaMap.get(item.productId);
      const fallbackHpp = prodMeta?.totalHpp ?? 0;
      const unitHpp =
        item.unitHppSnapshot !== null && item.unitHppSnapshot !== undefined
          ? item.unitHppSnapshot
          : fallbackHpp;
      const lineHpp =
        item.lineHppSnapshot !== null && item.lineHppSnapshot !== undefined
          ? item.lineHppSnapshot
          : unitHpp * item.quantity;
      const lineProfit = item.lineTotal - lineHpp;

      orderHpp += lineHpp;
      orderQty += item.quantity;
      totalItemsSold += item.quantity;

      const pAgg = prodAggMap.get(item.productId) ?? {
        productId: item.productId,
        name: item.productNameSnapshot,
        category: prodMeta?.category || "Menu",
        unitPrice: item.unitPrice,
        unitHpp,
        qtySold: 0,
        revenue: 0,
        hpp: 0,
        profit: 0,
      };
      pAgg.qtySold += item.quantity;
      pAgg.revenue += item.lineTotal;
      pAgg.hpp += lineHpp;
      pAgg.profit = pAgg.revenue - pAgg.hpp;
      prodAggMap.set(item.productId, pAgg);

      flatLines.push({
        occurredWib: timeStr,
        dateWib: dateKey,
        hourWib: hourStr,
        orderNumber: order.orderNumber,
        driverCode: order.driverProfile.driverCode,
        driverName: order.driverProfile.user.fullName,
        cartCode: order.driverProfile.cart?.cartCode || "-",
        area: order.driverProfile.assignedArea || "-",
        qrisLabel: isQris
          ? order.qrisProfile?.label ||
            order.driverProfile.qrisProfile?.label ||
            "QRIS"
          : "TUNAI",
        paymentMethod: order.paymentMethod,
        productName: item.productNameSnapshot,
        category: prodMeta?.category || "Menu",
        variantNotes: item.variantNotes || "Standar",
        qty: item.quantity,
        unitPrice: item.unitPrice,
        unitHpp,
        lineRevenue: item.lineTotal,
        lineHpp,
        lineProfit,
      });
    }

    totalHpp += orderHpp;

    const dEntry = dailyMap.get(dateKey) ?? {
      dateKey,
      shortLabel: formatShortDateWib(order.createdAt),
      dayName: getIndonesianDayName(dateKey),
      orders: 0,
      qty: 0,
      qrisRev: 0,
      cashRev: 0,
      revenue: 0,
      hpp: 0,
      profit: 0,
    };
    dEntry.orders += 1;
    dEntry.qty += orderQty;
    if (isQris) dEntry.qrisRev += order.totalAmount;
    else dEntry.cashRev += order.totalAmount;
    dEntry.revenue += order.totalAmount;
    dEntry.hpp += orderHpp;
    dEntry.profit = dEntry.revenue - dEntry.hpp;
    dailyMap.set(dateKey, dEntry);

    const drv = driverAggMap.get(order.driverProfileId);
    if (drv) {
      drv.ordersCount += 1;
      drv.qtySold += orderQty;
      if (isQris) drv.qrisRev += order.totalAmount;
      else drv.cashRev += order.totalAmount;
      drv.revenue += order.totalAmount;
      drv.hpp += orderHpp;
      drv.profit = drv.revenue - drv.hpp;
    }
  }

  const grossProfit = totalRevenue - totalHpp;
  const totalOrders = orders.length;
  const marginPct = calcMarginPercent(grossProfit, totalRevenue);
  const hppPct = calcMarginPercent(totalHpp, totalRevenue);
  const avgProfitPerItem =
    totalItemsSold > 0 ? Math.round(grossProfit / totalItemsSold) : 0;
  const avgHppPerItem =
    totalItemsSold > 0 ? Math.round(totalHpp / totalItemsSold) : 0;
  const aov = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

  const dailyRows = Array.from(dailyMap.values()).sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey)
  );
  const productRows = Array.from(prodAggMap.values()).sort(
    (a, b) => b.profit - a.profit || b.qtySold - a.qtySold
  );
  const driverRows = Array.from(driverAggMap.values()).sort(
    (a, b) => b.profit - a.profit || b.revenue - a.revenue
  );

  // =========================================================================
  // BUILD WORKBOOK
  // =========================================================================
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "JOZO Coffee Roaster — Sistem Joling";
  workbook.lastModifiedBy = params.actorName;
  workbook.created = new Date();
  workbook.modified = new Date();

  // =========================================================================
  // SHEET 1: DASHBOARD PROFIT (VISUAL EXECUTIVE DASHBOARD)
  // =========================================================================
  const ws1 = workbook.addWorksheet("1. Dashboard Profit", {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws1.columns = [
    { key: "A", width: 3 },
    { key: "B", width: 15 },
    { key: "C", width: 27 },
    { key: "D", width: 16 },
    { key: "E", width: 13 },
    { key: "F", width: 17 },
    { key: "G", width: 17 },
    { key: "H", width: 18 },
    { key: "I", width: 18 },
    { key: "J", width: 19 },
    { key: "K", width: 12 },
    { key: "L", width: 25 },
    { key: "M", width: 3 },
  ];

  // Helper to paint warm cream canvas margins on Sheet 1
  const paintRowCanvas = (rNum: number, height?: number) => {
    const r = ws1.getRow(rNum);
    if (height) r.height = height;
    for (let c = 1; c <= 13; c++) {
      r.getCell(c).fill = solidFill(COLORS.CREAM);
    }
    return r;
  };

  paintRowCanvas(1, 12);

  // Header Banner (Rows 2..4)
  for (const rNum of [2, 3, 4]) {
    paintRowCanvas(rNum, rNum === 3 ? 26 : 19);
    for (let c = 2; c <= 12; c++) {
      ws1.getRow(rNum).getCell(c).fill = solidFill(COLORS.NAVY);
    }
  }

  // Try embedding JOZO Logo in B2:B4
  let hasLogo = false;
  try {
    const logoPath = path.join(process.cwd(), "public", "brand", "jozo-logo.jpg");
    if (fs.existsSync(logoPath)) {
      const logoBuf = fs.readFileSync(logoPath);
      const imageId = workbook.addImage({
        buffer: logoBuf as unknown as ExcelJS.Buffer,
        extension: "jpeg",
      });
      ws1.addImage(imageId, {
        tl: { col: 1.15, row: 1.2 },
        ext: { width: 64, height: 64 },
      });
      hasLogo = true;
    }
  } catch {
    hasLogo = false;
  }

  const titleStartCol = hasLogo ? "C" : "B";
  ws1.mergeCells(`${titleStartCol}2:I2`);
  ws1.mergeCells(`${titleStartCol}3:I3`);
  ws1.mergeCells(`${titleStartCol}4:I4`);

  const brandTagCell = ws1.getCell(`${titleStartCol}2`);
  brandTagCell.value = "JOZO COFFEE ROASTER  •  SISTEM OPERASIONAL KOPI KELILING (JOLING)";
  brandTagCell.font = {
    name: "Calibri",
    size: 9.5,
    bold: true,
    color: { argb: COLORS.GOLD_TEXT },
  };
  brandTagCell.alignment = { vertical: "bottom", horizontal: "left" };

  const mainTitleCell = ws1.getCell(`${titleStartCol}3`);
  mainTitleCell.value = "EXECUTIVE DASHBOARD — HPP PRODUK & ANALISA GROSS PROFIT";
  mainTitleCell.font = {
    name: "Calibri",
    size: 16,
    bold: true,
    color: { argb: COLORS.WHITE },
  };
  mainTitleCell.alignment = { vertical: "middle", horizontal: "left" };

  const subTitleCell = ws1.getCell(`${titleStartCol}4`);
  subTitleCell.value = `Periode Aktif: ${period.label}   |   Rentang Tanggal: ${period.fromDate} s/d ${period.toDate} (WIB)`;
  subTitleCell.font = {
    name: "Calibri",
    size: 10,
    color: { argb: COLORS.SLATE_200 },
  };
  subTitleCell.alignment = { vertical: "top", horizontal: "left" };

  ws1.mergeCells("J2:L2");
  ws1.mergeCells("J3:L3");
  ws1.mergeCells("J4:L4");

  const meta1 = ws1.getCell("J2");
  meta1.value = `Waktu Ekspor: ${printedAtStr} WIB`;
  meta1.font = { name: "Calibri", size: 9, color: { argb: COLORS.SLATE_200 } };
  meta1.alignment = { vertical: "bottom", horizontal: "right" };

  const meta2 = ws1.getCell("J3");
  meta2.value = `Diekspor Oleh: ${params.actorName}`;
  meta2.font = {
    name: "Calibri",
    size: 10.5,
    bold: true,
    color: { argb: COLORS.WHITE },
  };
  meta2.alignment = { vertical: "middle", horizontal: "right" };

  const meta3 = ws1.getCell("J4");
  meta3.value = `Kelengkapan Resep HPP: ${configuredProductsCount} / ${productsRaw.length} Menu Terkonfigurasi`;
  meta3.font = {
    name: "Calibri",
    size: 9.5,
    bold: true,
    color: { argb: COLORS.MINT_TEXT },
  };
  meta3.alignment = { vertical: "top", horizontal: "right" };

  // Row 5: Crimson JOZO Accent Bar
  paintRowCanvas(5, 5);
  for (let c = 2; c <= 12; c++) {
    ws1.getRow(5).getCell(c).fill = solidFill(COLORS.RED);
  }

  paintRowCanvas(6, 12);

  // Helper to draw a styled 3-row KPI Scorecard
  const drawKpiCard = (opts: {
    startRow: number;
    startCol: number;
    endCol: number;
    accentColor: string;
    softHeaderBg: string;
    title: string;
    mainValue: string | number;
    numFmt?: string;
    valueColor: string;
    subtitle: string;
  }) => {
    const {
      startRow,
      startCol,
      endCol,
      accentColor,
      softHeaderBg,
      title,
      mainValue,
      numFmt,
      valueColor,
      subtitle,
    } = opts;

    ws1.mergeCells(startRow, startCol, startRow, endCol);
    ws1.mergeCells(startRow + 1, startCol, startRow + 1, endCol);
    ws1.mergeCells(startRow + 2, startCol, startRow + 2, endCol);

    for (let r = startRow; r <= startRow + 2; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const cell = ws1.getRow(r).getCell(c);
        cell.fill = solidFill(r === startRow ? softHeaderBg : COLORS.WHITE);
        cell.border = {
          top:
            r === startRow
              ? { style: "medium", color: { argb: accentColor } }
              : undefined,
          bottom:
            r === startRow + 2
              ? { style: "thin", color: { argb: COLORS.SLATE_300 } }
              : undefined,
          left:
            c === startCol
              ? { style: "thin", color: { argb: COLORS.SLATE_300 } }
              : undefined,
          right:
            c === endCol
              ? { style: "thin", color: { argb: COLORS.SLATE_300 } }
              : undefined,
        };
      }
    }

    const headerCell = ws1.getRow(startRow).getCell(startCol);
    headerCell.value = `  ${title}`;
    headerCell.font = {
      name: "Calibri",
      size: 9,
      bold: true,
      color: { argb: accentColor },
    };
    headerCell.alignment = { vertical: "middle", horizontal: "left" };

    const valCell = ws1.getRow(startRow + 1).getCell(startCol);
    valCell.value = mainValue;
    if (numFmt && typeof mainValue === "number") {
      valCell.numFmt = numFmt;
    }
    valCell.font = {
      name: "Calibri",
      size: typeof mainValue === "number" ? 17 : 13.5,
      bold: true,
      color: { argb: valueColor },
    };
    valCell.alignment = {
      vertical: "middle",
      horizontal: "left",
      indent: 1,
    };

    const subCell = ws1.getRow(startRow + 2).getCell(startCol);
    subCell.value = `  ${subtitle}`;
    subCell.font = {
      name: "Calibri",
      size: 9,
      color: { argb: COLORS.SLATE_500 },
    };
    subCell.alignment = { vertical: "middle", horizontal: "left" };
  };

  // KPI Cards Row Group 1 (Rows 7..9)
  paintRowCanvas(7, 20);
  paintRowCanvas(8, 30);
  paintRowCanvas(9, 20);

  drawKpiCard({
    startRow: 7,
    startCol: 2, // B..D
    endCol: 4,
    accentColor: COLORS.EMERALD,
    softHeaderBg: COLORS.EMERALD_SOFT,
    title: "GROSS PROFIT BERSIH (OMZET − HPP)",
    mainValue: grossProfit,
    numFmt: IDR_FORMAT,
    valueColor: COLORS.EMERALD,
    subtitle: `Margin Kotor: ${marginPct}%  •  Avg Profit: ${formatRupiah(avgProfitPerItem)}/item`,
  });

  drawKpiCard({
    startRow: 7,
    startCol: 6, // F..H
    endCol: 8,
    accentColor: COLORS.NAVY,
    softHeaderBg: COLORS.NAVY_SOFT,
    title: "TOTAL OMZET PENJUALAN LUNAS",
    mainValue: totalRevenue,
    numFmt: IDR_FORMAT,
    valueColor: COLORS.NAVY,
    subtitle: `${totalOrders} Transaksi  •  ${totalItemsSold} Item Terjual (AOV ${formatRupiah(aov)})`,
  });

  drawKpiCard({
    startRow: 7,
    startCol: 10, // J..L
    endCol: 12,
    accentColor: COLORS.RED,
    softHeaderBg: COLORS.RED_SOFT,
    title: "TOTAL MODAL HPP PRODUK TERPAKAI",
    mainValue: totalHpp,
    numFmt: IDR_FORMAT,
    valueColor: COLORS.RED,
    subtitle: `Porsi HPP: ${hppPct}% dari Omzet  •  Avg HPP: ${formatRupiah(avgHppPerItem)}/item`,
  });

  paintRowCanvas(10, 10);

  // KPI Cards Row Group 2 (Rows 11..13)
  paintRowCanvas(11, 20);
  paintRowCanvas(12, 28);
  paintRowCanvas(13, 20);

  const qrisShare = calcMarginPercent(qrisRevenue, totalRevenue);
  const cashShare = totalRevenue > 0 ? Math.round((100 - qrisShare) * 10) / 10 : 0;
  const topProd = productRows.find((p) => p.qtySold > 0) || productRows[0];
  const topDrv = driverRows.find((d) => d.ordersCount > 0) || driverRows[0];

  drawKpiCard({
    startRow: 11,
    startCol: 2,
    endCol: 4,
    accentColor: COLORS.NAVY,
    softHeaderBg: COLORS.NAVY_SOFT,
    title: "KOMPOSISI PEMBAYARAN QRIS VS TUNAI",
    mainValue: `QRIS ${formatRupiah(qrisRevenue)} (${qrisShare}%)`,
    valueColor: COLORS.NAVY,
    subtitle: `Tunai: ${formatRupiah(cashRevenue)} (${cashShare}%) • ${qrisOrdersCount} QRIS / ${cashOrdersCount} Tunai`,
  });

  drawKpiCard({
    startRow: 11,
    startCol: 6,
    endCol: 8,
    accentColor: COLORS.EMERALD,
    softHeaderBg: COLORS.EMERALD_SOFT,
    title: "MENU PENYUMBANG PROFIT TERTINGGI (#1)",
    mainValue: topProd ? topProd.name : "-",
    valueColor: COLORS.EMERALD,
    subtitle: topProd
      ? `Profit ${formatRupiah(topProd.profit)} (${topProd.qtySold} terjual • Margin ${calcMarginPercent(topProd.profit, topProd.revenue)}%)`
      : "Belum ada penjualan pada periode ini",
  });

  drawKpiCard({
    startRow: 11,
    startCol: 10,
    endCol: 12,
    accentColor: COLORS.RED,
    softHeaderBg: COLORS.RED_SOFT,
    title: "ARMADA / DRIVER PROFIT TERTINGGI (#1)",
    mainValue: topDrv ? `${topDrv.fullName} (${topDrv.cartCode})` : "-",
    valueColor: COLORS.NAVY_DARK,
    subtitle: topDrv
      ? `Profit ${formatRupiah(topDrv.profit)} dari Omzet ${formatRupiah(topDrv.revenue)}`
      : "Belum ada transaksi driver",
  });

  let cursorRow = 15;
  paintRowCanvas(14, 14);

  // Helper for Section Banner
  const addSectionBanner = (title: string, subtitle: string) => {
    paintRowCanvas(cursorRow, 24);
    ws1.mergeCells(cursorRow, 2, cursorRow, 12);
    for (let c = 2; c <= 12; c++) {
      const cell = ws1.getRow(cursorRow).getCell(c);
      cell.fill = solidFill(COLORS.NAVY_SOFT);
      cell.border = {
        left:
          c === 2 ? { style: "thick", color: { argb: COLORS.RED } } : undefined,
        top: { style: "thin", color: { argb: COLORS.SLATE_300 } },
        bottom: { style: "thin", color: { argb: COLORS.SLATE_300 } },
        right:
          c === 12
            ? { style: "thin", color: { argb: COLORS.SLATE_300 } }
            : undefined,
      };
    }
    const bannerCell = ws1.getRow(cursorRow).getCell(2);
    bannerCell.value = `  ${title}   —   ${subtitle}`;
    bannerCell.font = {
      name: "Calibri",
      size: 10.5,
      bold: true,
      color: { argb: COLORS.NAVY },
    };
    bannerCell.alignment = { vertical: "middle", horizontal: "left" };
    cursorRow++;
  };

  // Helper for Table Header Row (`B..L` = cols 2..12)
  const addDashboardTableHeader = (headers: { label: string; align?: "left" | "center" | "right" }[]) => {
    paintRowCanvas(cursorRow, 24);
    headers.forEach((h, idx) => {
      const col = 2 + idx;
      const cell = ws1.getRow(cursorRow).getCell(col);
      cell.value = h.label;
      cell.fill = solidFill(COLORS.NAVY);
      cell.font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.WHITE },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: h.align || "left",
      };
      cell.border = thinBorder(COLORS.NAVY_DARK);
    });
    cursorRow++;
  };

  // =========================================================================
  // SECTION 1: DAILY PROFIT TREND TABLE
  // =========================================================================
  addSectionBanner(
    "A. TREN HARIAN OMZET, MODAL HPP & GROSS PROFIT",
    `Rincian pergerakan harian sepanjang ${dailyRows.length} hari periode laporan`
  );

  addDashboardTableHeader([
    { label: "Tanggal (WIB)", align: "center" },
    { label: "Hari Operasional", align: "left" },
    { label: "Transaksi", align: "right" },
    { label: "Qty Item", align: "right" },
    { label: "Omzet QRIS", align: "right" },
    { label: "Omzet Tunai", align: "right" },
    { label: "Total Omzet", align: "right" },
    { label: "Total Modal HPP", align: "right" },
    { label: "Gross Profit", align: "right" },
    { label: "Margin", align: "right" },
    { label: "Grafik Visual Profit Harian", align: "left" },
  ]);

  const dailyStartRow = cursorRow;
  const maxDailyProfit = Math.max(1, ...dailyRows.map((d) => d.profit));

  dailyRows.forEach((d, idx) => {
    paintRowCanvas(cursorRow, 20);
    const bg = idx % 2 === 0 ? COLORS.WHITE : COLORS.SLATE_50;
    const r = ws1.getRow(cursorRow);

    const vals: (string | number | ExcelJS.CellFormulaValue)[] = [
      d.dateKey,
      `${d.dayName} (${d.shortLabel})`,
      d.orders,
      d.qty,
      d.qrisRev,
      d.cashRev,
      d.revenue,
      d.hpp,
      { formula: `H${cursorRow}-I${cursorRow}`, result: d.profit },
      {
        formula: `IF(H${cursorRow}>0,J${cursorRow}/H${cursorRow},0)`,
        result: d.revenue > 0 ? d.profit / d.revenue : 0,
      },
      `${makeVisualBar(d.profit, maxDailyProfit, 14)} ${
        d.profit > 0 ? formatRupiah(d.profit) : "-"
      }`,
    ];

    vals.forEach((v, cIdx) => {
      const col = 2 + cIdx;
      const cell = r.getCell(col);
      cell.value = v;
      cell.fill = solidFill(bg);
      cell.border = thinBorder(COLORS.SLATE_200);
      cell.font = {
        name: cIdx === 10 ? "Consolas" : "Calibri",
        size: cIdx === 10 ? 8.5 : 9.5,
        bold: cIdx === 6 || cIdx === 8 || cIdx === 9,
        color: {
          argb:
            cIdx === 8 || cIdx === 10
              ? COLORS.EMERALD
              : cIdx === 7
              ? COLORS.RED
              : cIdx === 6
              ? COLORS.NAVY
              : COLORS.SLATE_900,
        },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal:
          cIdx === 0
            ? "center"
            : cIdx === 1 || cIdx === 10
            ? "left"
            : "right",
      };
      if (cIdx === 2 || cIdx === 3) cell.numFmt = INT_FORMAT;
      if (cIdx >= 4 && cIdx <= 8) cell.numFmt = IDR_FORMAT;
      if (cIdx === 9) cell.numFmt = PCT_FORMAT;
    });

    cursorRow++;
  });

  const dailyEndRow = Math.max(dailyStartRow, cursorRow - 1);
  // Daily Totals Row
  paintRowCanvas(cursorRow, 23);
  {
    const r = ws1.getRow(cursorRow);
    for (let c = 2; c <= 12; c++) {
      const cell = r.getCell(c);
      cell.fill = solidFill(COLORS.NAVY_SOFT);
      cell.border = {
        top: { style: "medium", color: { argb: COLORS.NAVY } },
        bottom: { style: "double", color: { argb: COLORS.NAVY } },
        left: { style: "thin", color: { argb: COLORS.SLATE_300 } },
        right: { style: "thin", color: { argb: COLORS.SLATE_300 } },
      };
      cell.font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.NAVY_DARK },
      };
    }
    ws1.mergeCells(cursorRow, 2, cursorRow, 3);
    r.getCell(2).value = "TOTAL AKUMULASI PERIODE";
    r.getCell(2).alignment = { vertical: "middle", horizontal: "left" };

    const sumCols: { col: number; letter: string; res: number; fmt: string; color?: string }[] = [
      { col: 4, letter: "D", res: totalOrders, fmt: INT_FORMAT },
      { col: 5, letter: "E", res: totalItemsSold, fmt: INT_FORMAT },
      { col: 6, letter: "F", res: qrisRevenue, fmt: IDR_FORMAT },
      { col: 7, letter: "G", res: cashRevenue, fmt: IDR_FORMAT },
      { col: 8, letter: "H", res: totalRevenue, fmt: IDR_FORMAT, color: COLORS.NAVY },
      { col: 9, letter: "I", res: totalHpp, fmt: IDR_FORMAT, color: COLORS.RED },
      { col: 10, letter: "J", res: grossProfit, fmt: IDR_FORMAT, color: COLORS.EMERALD },
    ];
    for (const sc of sumCols) {
      const c = r.getCell(sc.col);
      c.value =
        dailyRows.length > 0
          ? {
              formula: `SUM(${sc.letter}${dailyStartRow}:${sc.letter}${dailyEndRow})`,
              result: sc.res,
            }
          : 0;
      c.numFmt = sc.fmt;
      c.alignment = { vertical: "middle", horizontal: "right" };
      if (sc.color) {
        c.font = { name: "Calibri", size: 10, bold: true, color: { argb: sc.color } };
      }
    }
    const mCell = r.getCell(11);
    mCell.value = {
      formula: `IF(H${cursorRow}>0,J${cursorRow}/H${cursorRow},0)`,
      result: totalRevenue > 0 ? grossProfit / totalRevenue : 0,
    };
    mCell.numFmt = PCT_FORMAT;
    mCell.alignment = { vertical: "middle", horizontal: "right" };
    mCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.EMERALD } };

    r.getCell(12).value = `Rata-rata ${formatRupiah(
      Math.round(grossProfit / Math.max(1, dailyRows.length))
    )} / hari`;
    r.getCell(12).alignment = { vertical: "middle", horizontal: "left" };
    cursorRow++;
  }

  paintRowCanvas(cursorRow++, 14);

  // =========================================================================
  // SECTION 2: PRODUCT PROFITABILITY BREAKDOWN
  // =========================================================================
  addSectionBanner(
    "B. ANALISA KONTRIBUSI PROFIT PER MENU / PRODUK",
    "Perbandingan harga jual, HPP resep, volume terjual, dan porsi kontribusi laba kotor"
  );

  addDashboardTableHeader([
    { label: "Rank", align: "center" },
    { label: "Nama Menu / Produk", align: "left" },
    { label: "Kategori", align: "left" },
    { label: "Terjual", align: "right" },
    { label: "Harga Jual/Unit", align: "right" },
    { label: "HPP Resep/Unit", align: "right" },
    { label: "Total Omzet", align: "right" },
    { label: "Total Modal HPP", align: "right" },
    { label: "Gross Profit", align: "right" },
    { label: "Margin", align: "right" },
    { label: "Porsi Kontribusi Profit", align: "left" },
  ]);

  const prodStartRow = cursorRow;
  const maxProdProfit = Math.max(1, ...productRows.map((p) => p.profit));

  productRows.forEach((p, idx) => {
    paintRowCanvas(cursorRow, 20);
    const bg = idx % 2 === 0 ? COLORS.WHITE : COLORS.SLATE_50;
    const r = ws1.getRow(cursorRow);
    const sharePct =
      grossProfit > 0 ? Math.max(0, calcMarginPercent(p.profit, grossProfit)) : 0;

    const vals: (string | number | ExcelJS.CellFormulaValue)[] = [
      `#${idx + 1}`,
      p.name,
      p.category,
      p.qtySold,
      p.unitPrice,
      p.unitHpp,
      p.revenue,
      p.hpp,
      { formula: `H${cursorRow}-I${cursorRow}`, result: p.profit },
      {
        formula: `IF(H${cursorRow}>0,J${cursorRow}/H${cursorRow},0)`,
        result: p.revenue > 0 ? p.profit / p.revenue : 0,
      },
      `${makeVisualBar(p.profit, maxProdProfit, 12)}  ${sharePct}%`,
    ];

    vals.forEach((v, cIdx) => {
      const col = 2 + cIdx;
      const cell = r.getCell(col);
      cell.value = v;
      cell.fill = solidFill(bg);
      cell.border = thinBorder(COLORS.SLATE_200);
      cell.font = {
        name: cIdx === 10 ? "Consolas" : "Calibri",
        size: cIdx === 10 ? 8.5 : 9.5,
        bold: cIdx === 1 || cIdx === 8 || cIdx === 9,
        color: {
          argb:
            cIdx === 8 || cIdx === 10
              ? COLORS.EMERALD
              : cIdx === 5 || cIdx === 7
              ? COLORS.RED
              : cIdx === 6
              ? COLORS.NAVY
              : COLORS.SLATE_900,
        },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal:
          cIdx === 0
            ? "center"
            : cIdx === 1 || cIdx === 2 || cIdx === 10
            ? "left"
            : "right",
      };
      if (cIdx === 3) cell.numFmt = INT_FORMAT;
      if (cIdx >= 4 && cIdx <= 8) cell.numFmt = IDR_FORMAT;
      if (cIdx === 9) cell.numFmt = PCT_FORMAT;
    });
    cursorRow++;
  });

  const prodEndRow = Math.max(prodStartRow, cursorRow - 1);
  paintRowCanvas(cursorRow, 23);
  {
    const r = ws1.getRow(cursorRow);
    for (let c = 2; c <= 12; c++) {
      const cell = r.getCell(c);
      cell.fill = solidFill(COLORS.EMERALD_SOFT);
      cell.border = {
        top: { style: "medium", color: { argb: COLORS.EMERALD } },
        bottom: { style: "double", color: { argb: COLORS.EMERALD } },
        left: { style: "thin", color: { argb: COLORS.SLATE_300 } },
        right: { style: "thin", color: { argb: COLORS.SLATE_300 } },
      };
      cell.font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.NAVY_DARK },
      };
    }
    ws1.mergeCells(cursorRow, 2, cursorRow, 4);
    r.getCell(2).value = "TOTAL SELURUH MENU";
    r.getCell(2).alignment = { vertical: "middle", horizontal: "left" };

    r.getCell(5).value = {
      formula: `SUM(E${prodStartRow}:E${prodEndRow})`,
      result: totalItemsSold,
    };
    r.getCell(5).numFmt = INT_FORMAT;
    r.getCell(5).alignment = { vertical: "middle", horizontal: "right" };

    r.getCell(8).value = {
      formula: `SUM(H${prodStartRow}:H${prodEndRow})`,
      result: totalRevenue,
    };
    r.getCell(8).numFmt = IDR_FORMAT;
    r.getCell(8).alignment = { vertical: "middle", horizontal: "right" };

    r.getCell(9).value = {
      formula: `SUM(I${prodStartRow}:I${prodEndRow})`,
      result: totalHpp,
    };
    r.getCell(9).numFmt = IDR_FORMAT;
    r.getCell(9).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(9).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.RED } };

    r.getCell(10).value = {
      formula: `SUM(J${prodStartRow}:J${prodEndRow})`,
      result: grossProfit,
    };
    r.getCell(10).numFmt = IDR_FORMAT;
    r.getCell(10).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(10).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.EMERALD } };

    r.getCell(11).value = {
      formula: `IF(H${cursorRow}>0,J${cursorRow}/H${cursorRow},0)`,
      result: totalRevenue > 0 ? grossProfit / totalRevenue : 0,
    };
    r.getCell(11).numFmt = PCT_FORMAT;
    r.getCell(11).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(11).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.EMERALD } };

    r.getCell(12).value = "100.0% Kontribusi";
    r.getCell(12).alignment = { vertical: "middle", horizontal: "left" };
    cursorRow++;
  }

  paintRowCanvas(cursorRow++, 14);

  // =========================================================================
  // SECTION 3: DRIVER & CART PROFIT PERFORMANCE
  // =========================================================================
  addSectionBanner(
    "C. PERFORMA PROFIT PER DRIVER & ARMADA GEROBAK",
    "Rekapitulasi omzet QRIS/Tunai, beban HPP, serta laba kotor per operator gerobak"
  );

  addDashboardTableHeader([
    { label: "ID Driver", align: "center" },
    { label: "Nama Driver", align: "left" },
    { label: "Gerobak & QRIS", align: "left" },
    { label: "Qty Item", align: "right" },
    { label: "Omzet QRIS", align: "right" },
    { label: "Omzet Tunai", align: "right" },
    { label: "Total Omzet", align: "right" },
    { label: "Total Modal HPP", align: "right" },
    { label: "Gross Profit", align: "right" },
    { label: "Margin", align: "right" },
    { label: "Visual Kontribusi Armada", align: "left" },
  ]);

  const drvStartRow = cursorRow;
  const maxDrvProfit = Math.max(1, ...driverRows.map((d) => d.profit));

  driverRows.forEach((drv, idx) => {
    paintRowCanvas(cursorRow, 20);
    const bg = idx % 2 === 0 ? COLORS.WHITE : COLORS.SLATE_50;
    const r = ws1.getRow(cursorRow);
    const sharePct =
      grossProfit > 0 ? Math.max(0, calcMarginPercent(drv.profit, grossProfit)) : 0;

    const vals: (string | number | ExcelJS.CellFormulaValue)[] = [
      drv.driverCode,
      `${drv.fullName} (${drv.ordersCount} trx)`,
      `${drv.cartCode} • ${drv.qrisLabel}`,
      drv.qtySold,
      drv.qrisRev,
      drv.cashRev,
      drv.revenue,
      drv.hpp,
      { formula: `H${cursorRow}-I${cursorRow}`, result: drv.profit },
      {
        formula: `IF(H${cursorRow}>0,J${cursorRow}/H${cursorRow},0)`,
        result: drv.revenue > 0 ? drv.profit / drv.revenue : 0,
      },
      `${makeVisualBar(drv.profit, maxDrvProfit, 12)}  ${sharePct}%`,
    ];

    vals.forEach((v, cIdx) => {
      const col = 2 + cIdx;
      const cell = r.getCell(col);
      cell.value = v;
      cell.fill = solidFill(bg);
      cell.border = thinBorder(COLORS.SLATE_200);
      cell.font = {
        name: cIdx === 10 ? "Consolas" : "Calibri",
        size: cIdx === 10 ? 8.5 : 9.5,
        bold: cIdx === 1 || cIdx === 8 || cIdx === 9,
        color: {
          argb:
            cIdx === 8 || cIdx === 10
              ? COLORS.EMERALD
              : cIdx === 7
              ? COLORS.RED
              : cIdx === 6
              ? COLORS.NAVY
              : COLORS.SLATE_900,
        },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal:
          cIdx === 0
            ? "center"
            : cIdx === 1 || cIdx === 2 || cIdx === 10
            ? "left"
            : "right",
      };
      if (cIdx === 3) cell.numFmt = INT_FORMAT;
      if (cIdx >= 4 && cIdx <= 8) cell.numFmt = IDR_FORMAT;
      if (cIdx === 9) cell.numFmt = PCT_FORMAT;
    });
    cursorRow++;
  });

  const drvEndRow = Math.max(drvStartRow, cursorRow - 1);
  paintRowCanvas(cursorRow, 23);
  {
    const r = ws1.getRow(cursorRow);
    for (let c = 2; c <= 12; c++) {
      const cell = r.getCell(c);
      cell.fill = solidFill(COLORS.NAVY_SOFT);
      cell.border = {
        top: { style: "medium", color: { argb: COLORS.NAVY } },
        bottom: { style: "double", color: { argb: COLORS.NAVY } },
        left: { style: "thin", color: { argb: COLORS.SLATE_300 } },
        right: { style: "thin", color: { argb: COLORS.SLATE_300 } },
      };
      cell.font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.NAVY_DARK },
      };
    }
    ws1.mergeCells(cursorRow, 2, cursorRow, 4);
    r.getCell(2).value = "TOTAL SELURUH ARMADA DRIVER";

    const drvSumCols: { col: number; letter: string; res: number; fmt: string; color?: string }[] = [
      { col: 5, letter: "E", res: totalItemsSold, fmt: INT_FORMAT },
      { col: 6, letter: "F", res: qrisRevenue, fmt: IDR_FORMAT },
      { col: 7, letter: "G", res: cashRevenue, fmt: IDR_FORMAT },
      { col: 8, letter: "H", res: totalRevenue, fmt: IDR_FORMAT, color: COLORS.NAVY },
      { col: 9, letter: "I", res: totalHpp, fmt: IDR_FORMAT, color: COLORS.RED },
      { col: 10, letter: "J", res: grossProfit, fmt: IDR_FORMAT, color: COLORS.EMERALD },
    ];
    for (const sc of drvSumCols) {
      const c = r.getCell(sc.col);
      c.value =
        driverRows.length > 0
          ? {
              formula: `SUM(${sc.letter}${drvStartRow}:${sc.letter}${drvEndRow})`,
              result: sc.res,
            }
          : 0;
      c.numFmt = sc.fmt;
      c.alignment = { vertical: "middle", horizontal: "right" };
      if (sc.color) {
        c.font = { name: "Calibri", size: 10, bold: true, color: { argb: sc.color } };
      }
    }
    r.getCell(11).value = {
      formula: `IF(H${cursorRow}>0,J${cursorRow}/H${cursorRow},0)`,
      result: totalRevenue > 0 ? grossProfit / totalRevenue : 0,
    };
    r.getCell(11).numFmt = PCT_FORMAT;
    r.getCell(11).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(11).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.EMERALD } };

    r.getCell(12).value = `${drivers.length} Armada Terdaftar`;
    cursorRow++;
  }

  paintRowCanvas(cursorRow, 16);

  // =========================================================================
  // SHEET 2: COMPREHENSIVE GRANULAR EXPORT DATA & HPP RECIPE MASTER
  // =========================================================================
  const ws2 = workbook.addWorksheet("2. Data Ekspor & Resep HPP", {
    views: [{ state: "frozen", ySplit: 5, showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws2.columns = [
    { key: "no", width: 6 },
    { key: "time", width: 20 },
    { key: "date", width: 13 },
    { key: "hour", width: 10 },
    { key: "orderNo", width: 19 },
    { key: "driverCode", width: 14 },
    { key: "driverName", width: 20 },
    { key: "cartCode", width: 12 },
    { key: "area", width: 20 },
    { key: "qrisLabel", width: 16 },
    { key: "method", width: 12 },
    { key: "product", width: 26 },
    { key: "category", width: 15 },
    { key: "variant", width: 20 },
    { key: "qty", width: 9 },
    { key: "unitPrice", width: 17 },
    { key: "unitHpp", width: 17 },
    { key: "lineRev", width: 18 },
    { key: "lineHpp", width: 18 },
    { key: "lineProfit", width: 19 },
    { key: "lineMargin", width: 13 },
  ];

  // Top Title Strip on Sheet 2 (Rows 1..3)
  ws2.mergeCells("A1:U1");
  ws2.mergeCells("A2:U2");
  ws2.mergeCells("A3:U3");

  ws2.getRow(1).height = 25;
  ws2.getRow(2).height = 19;
  ws2.getRow(3).height = 5;
  ws2.getRow(4).height = 10;

  for (let c = 1; c <= 21; c++) {
    ws2.getRow(1).getCell(c).fill = solidFill(COLORS.NAVY);
    ws2.getRow(2).getCell(c).fill = solidFill(COLORS.NAVY);
    ws2.getRow(3).getCell(c).fill = solidFill(COLORS.RED);
  }

  const s2Title = ws2.getCell("A1");
  s2Title.value =
    "  JOZO COFFEE ROASTER — DATA EKSPOR TRANSAKSI RINCI (PER ITEM) & MASTER KOMPOSISI RESEP HPP";
  s2Title.font = {
    name: "Calibri",
    size: 13,
    bold: true,
    color: { argb: COLORS.WHITE },
  };
  s2Title.alignment = { vertical: "middle", horizontal: "left" };

  const s2Sub = ws2.getCell("A2");
  s2Sub.value = `  Periode: ${period.label} (${period.fromDate} s/d ${period.toDate} WIB)   |   Total Baris Item Terjual: ${flatLines.length} baris dari ${totalOrders} order lunas   |   Diekspor: ${printedAtStr} WIB oleh ${params.actorName}`;
  s2Sub.font = {
    name: "Calibri",
    size: 9.5,
    color: { argb: COLORS.SLATE_200 },
  };
  s2Sub.alignment = { vertical: "middle", horizontal: "left" };

  // Row 5: Frozen Transaction Table Header (`A5:U5`)
  const txHeaders = [
    "No",
    "Waktu Transaksi (WIB)",
    "Tanggal WIB",
    "Jam WIB",
    "No. Order",
    "ID Driver",
    "Nama Driver",
    "ID Gerobak",
    "Area Operasional",
    "Profil QRIS",
    "Metode Bayar",
    "Nama Produk / Menu",
    "Kategori",
    "Varian / Catatan",
    "Qty",
    "Harga Jual / Unit",
    "HPP Snapshot / Unit",
    "Total Omzet Item",
    "Total Modal HPP",
    "Gross Profit Item",
    "Margin (%)",
  ];

  const headerRow2 = ws2.getRow(5);
  headerRow2.height = 26;
  txHeaders.forEach((label, idx) => {
    const cell = headerRow2.getCell(idx + 1);
    cell.value = label;
    cell.fill = solidFill(COLORS.NAVY);
    cell.font = {
      name: "Calibri",
      size: 9.5,
      bold: true,
      color: { argb: COLORS.WHITE },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: idx >= 14 ? "right" : idx === 0 || idx === 2 || idx === 3 || idx === 10 ? "center" : "left",
      wrapText: true,
    };
    cell.border = thinBorder(COLORS.NAVY_DARK);
  });

  let s2Row = 6;
  const txStartRow = s2Row;

  if (flatLines.length === 0) {
    ws2.mergeCells(s2Row, 1, s2Row, 21);
    const emptyCell = ws2.getRow(s2Row).getCell(1);
    emptyCell.value =
      "Tidak ada transaksi penjualan lunas pada rentang tanggal ini.";
    emptyCell.font = {
      name: "Calibri",
      size: 10,
      italic: true,
      color: { argb: COLORS.SLATE_500 },
    };
    emptyCell.alignment = { vertical: "middle", horizontal: "center" };
    ws2.getRow(s2Row).height = 24;
    s2Row++;
  } else {
    flatLines.forEach((line, idx) => {
      const r = ws2.getRow(s2Row);
      r.height = 19;
      const bg = idx % 2 === 0 ? COLORS.WHITE : COLORS.SLATE_50;

      const rowValues: (string | number | ExcelJS.CellFormulaValue)[] = [
        idx + 1,
        line.occurredWib,
        line.dateWib,
        line.hourWib,
        line.orderNumber,
        line.driverCode,
        line.driverName,
        line.cartCode,
        line.area,
        line.qrisLabel,
        line.paymentMethod,
        line.productName,
        line.category,
        line.variantNotes,
        line.qty,
        line.unitPrice,
        line.unitHpp,
        line.lineRevenue,
        line.lineHpp,
        { formula: `R${s2Row}-S${s2Row}`, result: line.lineProfit },
        {
          formula: `IF(R${s2Row}>0,T${s2Row}/R${s2Row},0)`,
          result: line.lineRevenue > 0 ? line.lineProfit / line.lineRevenue : 0,
        },
      ];

      rowValues.forEach((val, cIdx) => {
        const cell = r.getCell(cIdx + 1);
        cell.value = val;
        cell.fill = solidFill(bg);
        cell.border = thinBorder(COLORS.SLATE_200);

        const isMethod = cIdx === 10;
        const isProfit = cIdx === 19 || cIdx === 20;
        const isHpp = cIdx === 16 || cIdx === 18;
        const isRev = cIdx === 17;

        cell.font = {
          name: cIdx === 4 || cIdx === 5 || cIdx === 7 ? "Consolas" : "Calibri",
          size: 9.5,
          bold: isProfit || isRev || isMethod,
          color: {
            argb: isProfit
              ? COLORS.EMERALD
              : isHpp
              ? COLORS.RED
              : isRev
              ? COLORS.NAVY
              : isMethod
              ? line.paymentMethod === "QRIS"
                ? COLORS.NAVY
                : COLORS.RED
              : COLORS.SLATE_900,
          },
        };

        cell.alignment = {
          vertical: "middle",
          horizontal:
            cIdx >= 14
              ? "right"
              : cIdx === 0 || cIdx === 2 || cIdx === 3 || cIdx === 10
              ? "center"
              : "left",
        };

        if (cIdx === 14) cell.numFmt = INT_FORMAT;
        if (cIdx >= 15 && cIdx <= 19) cell.numFmt = IDR_FORMAT;
        if (cIdx === 20) cell.numFmt = PCT_FORMAT;
      });

      s2Row++;
    });
  }

  const txEndRow = Math.max(txStartRow, s2Row - 1);

  // Enable Excel AutoFilter across the transaction table!
  ws2.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: txEndRow, column: 21 },
  };

  // Grand Total Row for Transaction Lines
  {
    const r = ws2.getRow(s2Row);
    r.height = 24;
    for (let c = 1; c <= 21; c++) {
      const cell = r.getCell(c);
      cell.fill = solidFill(COLORS.EMERALD_SOFT);
      cell.border = {
        top: { style: "medium", color: { argb: COLORS.NAVY } },
        bottom: { style: "double", color: { argb: COLORS.NAVY } },
        left: { style: "thin", color: { argb: COLORS.SLATE_300 } },
        right: { style: "thin", color: { argb: COLORS.SLATE_300 } },
      };
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: true,
        color: { argb: COLORS.NAVY_DARK },
      };
    }

    ws2.mergeCells(s2Row, 1, s2Row, 14);
    r.getCell(1).value = `  GRAND TOTAL PENJUALAN PERIODE (${totalOrders} ORDER • ${flatLines.length} BARIS ITEM)`;
    r.getCell(1).alignment = { vertical: "middle", horizontal: "left" };

    if (flatLines.length > 0) {
      r.getCell(15).value = {
        formula: `SUM(O${txStartRow}:O${txEndRow})`,
        result: totalItemsSold,
      };
      r.getCell(18).value = {
        formula: `SUM(R${txStartRow}:R${txEndRow})`,
        result: totalRevenue,
      };
      r.getCell(19).value = {
        formula: `SUM(S${txStartRow}:S${txEndRow})`,
        result: totalHpp,
      };
      r.getCell(20).value = {
        formula: `SUM(T${txStartRow}:T${txEndRow})`,
        result: grossProfit,
      };
      r.getCell(21).value = {
        formula: `IF(R${s2Row}>0,T${s2Row}/R${s2Row},0)`,
        result: totalRevenue > 0 ? grossProfit / totalRevenue : 0,
      };
    } else {
      r.getCell(15).value = 0;
      r.getCell(18).value = 0;
      r.getCell(19).value = 0;
      r.getCell(20).value = 0;
      r.getCell(21).value = 0;
    }

    r.getCell(15).numFmt = INT_FORMAT;
    r.getCell(15).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(18).numFmt = IDR_FORMAT;
    r.getCell(18).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(18).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.NAVY } };
    r.getCell(19).numFmt = IDR_FORMAT;
    r.getCell(19).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(19).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.RED } };
    r.getCell(20).numFmt = IDR_FORMAT;
    r.getCell(20).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(20).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.EMERALD } };
    r.getCell(21).numFmt = PCT_FORMAT;
    r.getCell(21).alignment = { vertical: "middle", horizontal: "right" };
    r.getCell(21).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.EMERALD } };

    s2Row++;
  }

  s2Row += 2;

  // =========================================================================
  // SHEET 2 PART 2: MASTER BREAKDOWN KOMPOSISI ITEM HPP TIAP PRODUK
  // =========================================================================
  ws2.mergeCells(s2Row, 1, s2Row, 12);
  ws2.getRow(s2Row).height = 24;
  for (let c = 1; c <= 12; c++) {
    ws2.getRow(s2Row).getCell(c).fill = solidFill(COLORS.NAVY_SOFT);
    ws2.getRow(s2Row).getCell(c).border = {
      left: c === 1 ? { style: "thick", color: { argb: COLORS.RED } } : undefined,
      top: { style: "thin", color: { argb: COLORS.SLATE_300 } },
      bottom: { style: "thin", color: { argb: COLORS.SLATE_300 } },
      right: c === 12 ? { style: "thin", color: { argb: COLORS.SLATE_300 } } : undefined,
    };
  }
  const recipeBanner = ws2.getRow(s2Row).getCell(1);
  recipeBanner.value =
    "  REFERENSI MASTER RINCIAN KOMPONEN HPP TIAP PRODUK (RECIPE COST BREAKDOWN)";
  recipeBanner.font = {
    name: "Calibri",
    size: 10.5,
    bold: true,
    color: { argb: COLORS.NAVY },
  };
  recipeBanner.alignment = { vertical: "middle", horizontal: "left" };
  s2Row++;

  const recipeHeaders = [
    { colStart: 1, colEnd: 1, label: "No", align: "center" as const },
    { colStart: 2, colEnd: 3, label: "Nama Menu / Produk", align: "left" as const },
    { colStart: 4, colEnd: 5, label: "Kategori Menu", align: "left" as const },
    { colStart: 6, colEnd: 7, label: "Nama Komponen Penyusun HPP", align: "left" as const },
    { colStart: 8, colEnd: 8, label: "Takaran", align: "center" as const },
    { colStart: 9, colEnd: 9, label: "Biaya Item HPP", align: "right" as const },
    { colStart: 10, colEnd: 10, label: "Harga Jual Menu", align: "right" as const },
    { colStart: 11, colEnd: 11, label: "Total HPP Menu", align: "right" as const },
    { colStart: 12, colEnd: 12, label: "Profit / Porsi (%)", align: "right" as const },
  ];

  ws2.getRow(s2Row).height = 24;
  for (const rh of recipeHeaders) {
    if (rh.colEnd > rh.colStart) {
      ws2.mergeCells(s2Row, rh.colStart, s2Row, rh.colEnd);
    }
    for (let c = rh.colStart; c <= rh.colEnd; c++) {
      const cell = ws2.getRow(s2Row).getCell(c);
      cell.fill = solidFill(COLORS.NAVY);
      cell.border = thinBorder(COLORS.NAVY_DARK);
    }
    const lead = ws2.getRow(s2Row).getCell(rh.colStart);
    lead.value = rh.label;
    lead.font = {
      name: "Calibri",
      size: 9.5,
      bold: true,
      color: { argb: COLORS.WHITE },
    };
    lead.alignment = { vertical: "middle", horizontal: rh.align };
  }
  s2Row++;

  let recipeIdx = 1;
  Array.from(productMetaMap.values()).forEach((prod, pIdx) => {
    const bg = pIdx % 2 === 0 ? COLORS.WHITE : COLORS.SLATE_50;
    const components =
      prod.costItems.length > 0
        ? prod.costItems
        : [
            {
              id: "none",
              productId: prod.id,
              itemName: "(Belum dijabarkan komponen HPP)",
              specNote: "-",
              costAmount: prod.totalHpp,
              sortOrder: 1,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ];

    components.forEach((comp, cIdx) => {
      const r = ws2.getRow(s2Row);
      r.height = 19;
      ws2.mergeCells(s2Row, 2, s2Row, 3);
      ws2.mergeCells(s2Row, 4, s2Row, 5);
      ws2.mergeCells(s2Row, 6, s2Row, 7);

      for (let c = 1; c <= 12; c++) {
        const cell = r.getCell(c);
        cell.fill = solidFill(bg);
        cell.border = thinBorder(COLORS.SLATE_200);
        cell.font = {
          name: "Calibri",
          size: 9.5,
          color: { argb: COLORS.SLATE_900 },
        };
      }

      r.getCell(1).value = recipeIdx++;
      r.getCell(1).alignment = { vertical: "middle", horizontal: "center" };

      r.getCell(2).value = cIdx === 0 ? prod.name : `   ↳ ${prod.name}`;
      r.getCell(2).font = {
        name: "Calibri",
        size: 9.5,
        bold: cIdx === 0,
        color: { argb: cIdx === 0 ? COLORS.NAVY : COLORS.SLATE_500 },
      };

      r.getCell(4).value = cIdx === 0 ? prod.category : "";
      r.getCell(6).value = comp.itemName;
      r.getCell(6).font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.SLATE_700 },
      };

      r.getCell(8).value = comp.specNote || "-";
      r.getCell(8).alignment = { vertical: "middle", horizontal: "center" };

      r.getCell(9).value = comp.costAmount;
      r.getCell(9).numFmt = IDR_FORMAT;
      r.getCell(9).alignment = { vertical: "middle", horizontal: "right" };
      r.getCell(9).font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.RED },
      };

      if (cIdx === 0) {
        const unitProf = prod.price - prod.totalHpp;
        const unitMarg = calcMarginPercent(unitProf, prod.price);

        r.getCell(10).value = prod.price;
        r.getCell(10).numFmt = IDR_FORMAT;
        r.getCell(10).alignment = { vertical: "middle", horizontal: "right" };
        r.getCell(10).font = {
          name: "Calibri",
          size: 9.5,
          bold: true,
          color: { argb: COLORS.NAVY },
        };

        r.getCell(11).value = prod.totalHpp;
        r.getCell(11).numFmt = IDR_FORMAT;
        r.getCell(11).alignment = { vertical: "middle", horizontal: "right" };
        r.getCell(11).font = {
          name: "Calibri",
          size: 9.5,
          bold: true,
          color: { argb: COLORS.RED },
        };

        r.getCell(12).value = `${formatRupiah(unitProf)} (${unitMarg}%)`;
        r.getCell(12).alignment = { vertical: "middle", horizontal: "right" };
        r.getCell(12).font = {
          name: "Calibri",
          size: 9.5,
          bold: true,
          color: { argb: COLORS.EMERALD },
        };
      }

      s2Row++;
    });
  });

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const filename = `Laporan_Profit_HPP_JOZO_${period.fromDate}_sd_${period.toDate}.xlsx`;

  return {
    buffer: Buffer.from(rawBuffer),
    filename,
  };
}
