import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { listProductsLean } from "@/lib/product-query";
import { requireAuth, requirePermission } from "@/lib/api-auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getOperationalDateWib, parseVariants } from "@/lib/format";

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

  return NextResponse.json({
    stockDate,
    carts,
    products: products.map((p) => ({
      ...p,
      parsedVariants: parseVariants(p.variantsJson),
    })),
    stocks,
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
