import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.PRODUCTS_MANAGE);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Menu tidak ditemukan." }, { status: 404 });
  }

  try {
    const body = await request.json();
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
        imageUrl: body.imageUrl ? String(body.imageUrl).trim() : existing.imageUrl,
        variantsJson: body.variantsJson
          ? String(body.variantsJson)
          : existing.variantsJson,
        isAvailable:
          body.isAvailable !== undefined
            ? Boolean(body.isAvailable)
            : existing.isAvailable,
      },
    });
    return NextResponse.json({ product: updated });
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
    // Archive by marking unavailable instead of breaking historical receipts
    await prisma.product.update({
      where: { id },
      data: { isAvailable: false },
    });
    return NextResponse.json({
      ok: true,
      archived: true,
      message: "Menu pernah terjual sehingga dinonaktifkan agar histori struk tetap aman.",
    });
  }

  await prisma.product.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
