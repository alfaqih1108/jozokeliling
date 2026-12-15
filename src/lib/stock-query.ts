import { prisma } from "./prisma";
import { listProductsLean, type LeanProductRow } from "./product-query";
import { getOperationalDateWib, getWibDayBounds, parseVariants } from "./format";

export interface StockBundleProduct extends LeanProductRow {
  parsedVariants: { temps: string[]; sugars: string[] };
}

export interface StockBundleCart {
  id: string;
  cartCode: string;
  cartName: string;
  driverProfile: {
    driverCode: string;
    userId: string;
    user: { fullName: string };
  } | null;
}

export interface StockBundleRecord {
  id: string;
  stockDate: string;
  cartId: string;
  productId: string;
  variantKey: string;
  initialQty: number;
  remainingQty: number;
  updatedBy: string | null;
}

export interface ShiftReturnProductDto {
  productId: string;
  productName: string;
  category: string;
  variantKey: string;
  initialQty: number;
  soldQty: number;
  returnedQty: number;
}

export interface ShiftHistoryRowDto {
  id: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  driverName: string;
  cartCode: string;
  openingCash: number;
  cashTotal: number;
  qrisTotal: number;
  grandTotal: number;
  expectedCashDeposit: number;
  closingCashReported: number | null;
  cashDifference: number | null;
  paidOrdersCount: number;
  notes: string | null;
  returnedProducts: ShiftReturnProductDto[];
}

export interface StockBundleData {
  stockDate: string;
  carts: StockBundleCart[];
  products: StockBundleProduct[];
  stocks: StockBundleRecord[];
  shiftHistory: ShiftHistoryRowDto[];
}

export async function getStockBundleData(params: {
  stockDate?: string;
  requestedCartId?: string;
  isManager: boolean;
  driverCartId?: string;
}): Promise<StockBundleData> {
  const stockDate = params.stockDate || getOperationalDateWib();
  const effectiveCartId = params.isManager
    ? params.requestedCartId || ""
    : params.driverCartId || "";

  const [carts, products, stocks] = await Promise.all([
    params.isManager
      ? prisma.cart.findMany({
          orderBy: { cartCode: "asc" },
          select: {
            id: true,
            cartCode: true,
            cartName: true,
            driverProfile: {
              select: {
                driverCode: true,
                userId: true,
                user: { select: { fullName: true } },
              },
            },
          },
        })
      : prisma.cart.findMany({
          where: { id: params.driverCartId || "__none__" },
          select: {
            id: true,
            cartCode: true,
            cartName: true,
            driverProfile: {
              select: {
                driverCode: true,
                userId: true,
                user: { select: { fullName: true } },
              },
            },
          },
        }),
    listProductsLean(),
    prisma.cartDailyStock.findMany({
      where: {
        stockDate,
        ...(effectiveCartId ? { cartId: effectiveCartId } : {}),
      },
      select: {
        id: true,
        stockDate: true,
        cartId: true,
        productId: true,
        variantKey: true,
        initialQty: true,
        remainingQty: true,
        updatedBy: true,
      },
    }),
  ]);

  let shiftHistory: ShiftHistoryRowDto[] = [];

  if (params.isManager) {
    const targetCartId = effectiveCartId || carts[0]?.id || "";
    if (targetCartId) {
      const { startUtc, endUtc } = getWibDayBounds(stockDate);
      const targetCart = carts.find((c) => c.id === targetCartId);
      const targetDriverUserId = targetCart?.driverProfile?.userId;

      const rawShifts = await prisma.shift.findMany({
        where: {
          AND: [
            {
              OR: [
                { cartId: targetCartId },
                ...(targetDriverUserId
                  ? [{ cartId: null, driverUserId: targetDriverUserId }]
                  : []),
              ],
            },
            {
              OR: [
                { startedAt: { gte: startUtc, lte: endUtc } },
                { endedAt: { gte: startUtc, lte: endUtc } },
              ],
            },
          ],
        },
        include: {
          driverUser: { select: { fullName: true } },
          cart: { select: { cartCode: true } },
        },
        orderBy: { startedAt: "desc" },
      });

      const shiftIds = rawShifts.map((s) => s.id);
      const orderAggs =
        shiftIds.length > 0
          ? await prisma.order.groupBy({
              by: ["shiftId", "paymentMethod"],
              where: {
                shiftId: { in: shiftIds },
                paymentStatus: "PAID",
              },
              _sum: { totalAmount: true },
              _count: { _all: true },
            })
          : [];

      const aggByShift = new Map<
        string,
        { qrisTotal: number; cashTotal: number; paidOrdersCount: number }
      >();
      for (const row of orderAggs) {
        const cur = aggByShift.get(row.shiftId) || {
          qrisTotal: 0,
          cashTotal: 0,
          paidOrdersCount: 0,
        };
        cur.paidOrdersCount += row._count._all;
        if (row.paymentMethod === "QRIS") {
          cur.qrisTotal += row._sum.totalAmount ?? 0;
        } else {
          cur.cashTotal += row._sum.totalAmount ?? 0;
        }
        aggByShift.set(row.shiftId, cur);
      }

      const productLookup = new Map(products.map((p) => [p.id, p]));
      const cartDayStocks = stocks.filter((s) => s.cartId === targetCartId);

      shiftHistory = rawShifts.map((s) => {
        const agg = aggByShift.get(s.id) || {
          qrisTotal: 0,
          cashTotal: 0,
          paidOrdersCount: 0,
        };
        const expectedCashDeposit = s.openingCash + agg.cashTotal;
        const cashDifference =
          s.closingCashReported !== null && s.closingCashReported !== undefined
            ? s.closingCashReported - expectedCashDeposit
            : null;

        let returnedProducts: ShiftReturnProductDto[] = [];
        if (s.returnedStockJson) {
          try {
            const parsed = JSON.parse(s.returnedStockJson);
            if (Array.isArray(parsed)) {
              returnedProducts = parsed;
            }
          } catch {
            returnedProducts = [];
          }
        } else {
          returnedProducts = cartDayStocks
            .filter((st) => st.initialQty > 0 || st.remainingQty > 0)
            .map((st) => {
              const p = productLookup.get(st.productId);
              return {
                productId: st.productId,
                productName: p?.name || "Menu",
                category: p?.category || "-",
                variantKey: st.variantKey,
                initialQty: st.initialQty,
                soldQty: Math.max(0, st.initialQty - st.remainingQty),
                returnedQty: st.remainingQty,
              };
            });
        }

        return {
          id: s.id,
          status: s.status,
          startedAt: s.startedAt.toISOString(),
          endedAt: s.endedAt ? s.endedAt.toISOString() : null,
          driverName: s.driverUser.fullName,
          cartCode: s.cart?.cartCode || targetCart?.cartCode || "-",
          openingCash: s.openingCash,
          cashTotal: agg.cashTotal,
          qrisTotal: agg.qrisTotal,
          grandTotal: agg.qrisTotal + agg.cashTotal,
          expectedCashDeposit,
          closingCashReported: s.closingCashReported,
          cashDifference,
          paidOrdersCount: agg.paidOrdersCount,
          notes: s.notes,
          returnedProducts,
        };
      });
    }
  }

  return {
    stockDate,
    carts,
    products: products.map((p) => ({
      ...p,
      parsedVariants: parseVariants(p.variantsJson),
    })),
    stocks,
    shiftHistory,
  };
}
