import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { listProductsLean } from "@/lib/product-query";
import { requireAuth, requirePermission } from "@/lib/api-auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getOperationalDateWib, getWibDayBounds, parseVariants } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const stockDate = searchParams.get("date") || getOperationalDateWib();
  const requestedCartId = searchParams.get("cartId") || "";

  const isManager =
    auth.session.role.code === "SUPER_ADMIN" ||
    hasPermission(auth.session.role.permissions, PERMISSIONS.STOCK_MANAGE) ||
    hasPermission(auth.session.role.permissions, PERMISSIONS.DASHBOARD_VIEW);

  const driverCartId = auth.session.driverProfile?.cart?.id || "";
  const effectiveCartId = isManager ? requestedCartId : driverCartId;

  const [carts, products, stocks] = await Promise.all([
    isManager
      ? prisma.cart.findMany({
          orderBy: { cartCode: "asc" },
          include: {
            driverProfile: {
              include: {
                user: { select: { fullName: true } },
              },
            },
          },
        })
      : prisma.cart.findMany({
          where: { id: driverCartId || "__none__" },
          include: {
            driverProfile: {
              include: {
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
    }),
  ]);

  let shiftHistory: {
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
    returnedProducts: {
      productId: string;
      productName: string;
      category: string;
      variantKey: string;
      initialQty: number;
      soldQty: number;
      returnedQty: number;
    }[];
  }[] = [];

  if (isManager) {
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

        let returnedProducts: {
          productId: string;
          productName: string;
          category: string;
          variantKey: string;
          initialQty: number;
          soldQty: number;
          returnedQty: number;
        }[] = [];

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

  return NextResponse.json({
    stockDate,
    carts,
    products: products.map((p) => ({
      ...p,
      parsedVariants: parseVariants(p.variantsJson),
    })),
    stocks,
    shiftHistory,
  });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.STOCK_MANAGE);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const stockDate = String(body.stockDate || getOperationalDateWib());
    const action = body.action ? String(body.action) : "UPSERT";

    if (action === "APPLY_DEFAULT") {
      const cartId = String(body.cartId || "");
      if (!cartId) {
        return NextResponse.json(
          { error: "Pilih ID Gerobak terlebih dahulu." },
          { status: 400 }
        );
      }
      const products = await prisma.product.findMany({
        where: { isAvailable: true },
        select: { id: true, variantsJson: true },
      });

      await prisma.$transaction(async (tx) => {
        for (const prod of products) {
          const variants = parseVariants(prod.variantsJson);
          const keys = variants.temps.length > 0 ? variants.temps : ["ALL"];
          for (const vk of keys) {
            const defaultQty = vk === "Ice" ? 25 : vk === "Hot" ? 12 : 18;
            const existing = await tx.cartDailyStock.findUnique({
              where: {
                stockDate_cartId_productId_variantKey: {
                  stockDate,
                  cartId,
                  productId: prod.id,
                  variantKey: vk,
                },
              },
            });
            if (existing) {
              const sold = Math.max(0, existing.initialQty - existing.remainingQty);
              await tx.cartDailyStock.update({
                where: { id: existing.id },
                data: {
                  initialQty: defaultQty,
                  remainingQty: Math.max(0, defaultQty - sold),
                  updatedBy: auth.session.fullName,
                },
              });
            } else {
              await tx.cartDailyStock.create({
                data: {
                  stockDate,
                  cartId,
                  productId: prod.id,
                  variantKey: vk,
                  initialQty: defaultQty,
                  remainingQty: defaultQty,
                  updatedBy: auth.session.fullName,
                },
              });
            }
          }
        }
      });

      return NextResponse.json({ ok: true });
    }

    const entries: {
      cartId: string;
      productId: string;
      variantKey: string;
      initialQty: number;
    }[] = Array.isArray(body.entries) ? body.entries : [];

    if (entries.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada data stok untuk disimpan." },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      for (const entry of entries) {
        const cleanQty = Math.max(0, Math.round(Number(entry.initialQty) || 0));
        const variantKey = String(entry.variantKey || "ALL");

        const existing = await tx.cartDailyStock.findUnique({
          where: {
            stockDate_cartId_productId_variantKey: {
              stockDate,
              cartId: entry.cartId,
              productId: entry.productId,
              variantKey,
            },
          },
        });

        if (existing) {
          const sold = Math.max(0, existing.initialQty - existing.remainingQty);
          await tx.cartDailyStock.update({
            where: { id: existing.id },
            data: {
              initialQty: cleanQty,
              remainingQty: Math.max(0, cleanQty - sold),
              updatedBy: auth.session.fullName,
            },
          });
        } else {
          await tx.cartDailyStock.create({
            data: {
              stockDate,
              cartId: entry.cartId,
              productId: entry.productId,
              variantKey,
              initialQty: cleanQty,
              remainingQty: cleanQty,
              updatedBy: auth.session.fullName,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.session.userId,
          action: "UPDATE_CART_STOCK",
          targetType: "CART_DAILY_STOCK",
          targetId: entries[0].cartId,
          details: `${auth.session.fullName} memperbarui ${entries.length} varian stok gerobak tanggal ${stockDate}`,
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Save stock error:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan stok harian gerobak." },
      { status: 500 }
    );
  }
}
