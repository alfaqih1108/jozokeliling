import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export async function PUT(
  request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.PROFIT_MANAGE);
  if (auth.error) return auth.error;
  const { session } = auth;

  const { productId } = await context.params;
  const existingProduct = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, name: true, price: true },
  });

  if (!existingProduct) {
    return NextResponse.json(
      { error: "Produk tidak ditemukan." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const rawItems: {
      itemName?: unknown;
      specNote?: unknown;
      costAmount?: unknown;
    }[] = Array.isArray(body.items) ? body.items : [];
    const recalculatePastOrders = Boolean(body.recalculatePastOrders);

    const cleanedItems = rawItems
      .map((row, idx) => {
        const itemName = String(row.itemName || "").trim();
        const specNote = row.specNote ? String(row.specNote).trim() : null;
        const costRaw = Number(row.costAmount);
        const costAmount =
          Number.isFinite(costRaw) && costRaw >= 0 ? Math.round(costRaw) : -1;
        return {
          itemName,
          specNote: specNote || null,
          costAmount,
          sortOrder: idx + 1,
        };
      })
      .filter((r) => r.itemName.length > 0 || r.costAmount > 0);

    for (const item of cleanedItems) {
      if (!item.itemName) {
        return NextResponse.json(
          { error: "Nama komponen item HPP wajib diisi pada setiap baris." },
          { status: 400 }
        );
      }
      if (item.costAmount < 0) {
        return NextResponse.json(
          { error: `Nominal biaya HPP untuk "${item.itemName}" tidak valid.` },
          { status: 400 }
        );
      }
    }

    const totalHpp = cleanedItems.reduce((sum, r) => sum + r.costAmount, 0);

    await prisma.$transaction(async (tx) => {
      await tx.productCostItem.deleteMany({
        where: { productId: existingProduct.id },
      });

      if (cleanedItems.length > 0) {
        await tx.productCostItem.createMany({
          data: cleanedItems.map((item) => ({
            productId: existingProduct.id,
            itemName: item.itemName,
            specNote: item.specNote,
            costAmount: item.costAmount,
            sortOrder: item.sortOrder,
          })),
        });
      }

      await tx.product.update({
        where: { id: existingProduct.id },
        data: {
          totalHpp,
          hppUpdatedAt: new Date(),
        },
      });

      if (recalculatePastOrders) {
        await tx.$executeRaw`
          UPDATE "OrderItem"
          SET "unitHppSnapshot" = ${totalHpp},
              "lineHppSnapshot" = ${totalHpp} * "quantity"
          WHERE "productId" = ${existingProduct.id}
        `;
      } else {
        await tx.$executeRaw`
          UPDATE "OrderItem"
          SET "unitHppSnapshot" = ${totalHpp},
              "lineHppSnapshot" = ${totalHpp} * "quantity"
          WHERE "productId" = ${existingProduct.id}
            AND "unitHppSnapshot" IS NULL
        `;
      }

      await tx.auditLog.create({
        data: {
          actorUserId: session.userId,
          action: "PRODUCT_HPP_UPDATE",
          targetType: "Product",
          targetId: existingProduct.id,
          details: JSON.stringify({
            productName: existingProduct.name,
            price: existingProduct.price,
            totalHpp,
            componentsCount: cleanedItems.length,
            recalculatePastOrders,
          }),
        },
      });
    });

    return NextResponse.json({
      ok: true,
      productId: existingProduct.id,
      totalHpp,
      unitProfit: existingProduct.price - totalHpp,
    });
  } catch (err) {
    console.error("PUT /api/profit/hpp/[productId] error:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan rincian HPP produk." },
      { status: 500 }
    );
  }
}
