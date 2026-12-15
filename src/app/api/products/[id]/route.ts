import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toPublicProductImageUrl } from "@/lib/product-query";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.PRODUCTS_MANAGE);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.product.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      category: true,
      description: true,
      price: true,
      variantsJson: true,
      isAvailable: true,
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Menu tidak ditemukan." }, { status: 404 });
  }

  try {
    const body = await request.json();
    const rawIncomingImg = body.imageUrl ? String(body.imageUrl).trim() : "";
    const shouldUpdateImage =
      rawIncomingImg.length > 0 &&
      !rawIncomingImg.startsWith(`/api/images/product/${id}`);

    const updated = await prisma.product.update({
      where: { id },
      data: {
        name: body.name ? String(body.name).trim() : existing.name,
        category: body.category ? String(body.category).trim() : existing.category,
        description:
          body.description !== undefined
            ? body.description
              ? String(body.description).trim()
              : null
            : existing.description,
        price:
          body.price !== undefined && !Number.isNaN(Number(body.price))
            ? Math.round(Number(body.price))
            : existing.price,
        ...(shouldUpdateImage ? { imageUrl: rawIncomingImg } : {}),
        variantsJson: body.variantsJson
          ? String(body.variantsJson)
          : existing.variantsJson,
        isAvailable:
          body.isAvailable !== undefined
            ? Boolean(body.isAvailable)
            : existing.isAvailable,
      },
    });
    return NextResponse.json({
      product: {
        ...updated,
        imageUrl: toPublicProductImageUrl(
          updated.id,
          updated.imageUrl,
          updated.updatedAt
        ),
      },
    });
  } catch (err) {
    console.error("Update product error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui menu." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.PRODUCTS_MANAGE);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const usedCount = await prisma.orderItem.count({ where: { productId: id } });
  if (usedCount > 0) {
    // Archive and hide from active menus while preserving historical order/HPP receipts
    await prisma.product.update({
      where: { id },
      data: { isAvailable: false, isArchived: true },
    });
    return NextResponse.json({
      ok: true,
      archived: true,
      message: "Menu berhasil dihapus dari daftar aktif (histori penjualan lama tetap aman).",
    });
  }

  await prisma.product.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
