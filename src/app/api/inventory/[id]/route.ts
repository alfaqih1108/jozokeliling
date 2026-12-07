import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { INVENTORY_CATEGORIES, roundQty } from "@/lib/inventory";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.INVENTORY_MANAGE);
  if (auth.error) return auth.error;
  const { session } = auth;

  const { id } = await context.params;
  const existing = await prisma.inventoryItem.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json(
      { error: "Data barang inventori tidak ditemukan." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const validCategories = new Set<string>(INVENTORY_CATEGORIES.map((c) => c.value));

    const nextCategory =
      body.category && validCategories.has(String(body.category))
        ? String(body.category)
        : existing.category;
    const isAsset = nextCategory === "PERALATAN_ASET";

    const nextName =
      body.name !== undefined && String(body.name).trim()
        ? String(body.name).trim()
        : existing.name;

    const nextUnit =
      body.unit !== undefined && String(body.unit).trim()
        ? String(body.unit).trim()
        : existing.unit;

    const nextMinStock =
      body.minStock !== undefined
        ? Math.max(0, roundQty(Number(body.minStock) || 0))
        : existing.minStock;

    const nextEstDaily =
      isAsset
        ? null
        : body.estimatedDailyUsage !== undefined
        ? body.estimatedDailyUsage === null || body.estimatedDailyUsage === ""
          ? null
          : Number(body.estimatedDailyUsage) > 0
          ? roundQty(Number(body.estimatedDailyUsage))
          : null
        : existing.estimatedDailyUsage;

    const nextHasExpiry = isAsset
      ? false
      : body.hasExpiry !== undefined
      ? Boolean(body.hasExpiry)
      : existing.hasExpiry;

    const nextStorageLocation =
      body.storageLocation !== undefined
        ? body.storageLocation
          ? String(body.storageLocation).trim()
          : null
        : existing.storageLocation;

    const nextAssetCondition = isAsset
      ? body.assetCondition
        ? String(body.assetCondition).trim()
        : existing.assetCondition || "BAIK"
      : null;

    const nextNotes =
      body.notes !== undefined
        ? body.notes
          ? String(body.notes).trim()
          : null
        : existing.notes;

    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.update({
        where: { id },
        data: {
          name: nextName,
          category: nextCategory,
          unit: nextUnit,
          minStock: nextMinStock,
          estimatedDailyUsage: nextEstDaily,
          hasExpiry: nextHasExpiry,
          storageLocation: nextStorageLocation,
          assetCondition: nextAssetCondition,
          notes: nextNotes,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: session.userId,
          action: "INVENTORY_ITEM_UPDATE",
          targetType: "InventoryItem",
          targetId: item.id,
          details: JSON.stringify({
            sku: item.sku,
            name: item.name,
            category: item.category,
            assetCondition: item.assetCondition,
          }),
        },
      });

      return item;
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("PATCH /api/inventory/[id] error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui master barang gudang." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.INVENTORY_MANAGE);
  if (auth.error) return auth.error;
  const { session } = auth;

  const { id } = await context.params;
  const existing = await prisma.inventoryItem.findUnique({
    where: { id },
    select: { id: true, sku: true, name: true },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Data barang inventori tidak ditemukan." },
      { status: 404 }
    );
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.inventoryItem.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          actorUserId: session.userId,
          action: "INVENTORY_ITEM_DELETE",
          targetType: "InventoryItem",
          targetId: id,
          details: JSON.stringify({ sku: existing.sku, name: existing.name }),
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/inventory/[id] error:", err);
    return NextResponse.json(
      { error: "Gagal menghapus barang inventori." },
      { status: 500 }
    );
  }
}
