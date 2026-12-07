import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  generateBatchCode,
  generateNextInventorySku,
  getInventoryDashboardData,
  INVENTORY_CATEGORIES,
  roundQty,
} from "@/lib/inventory";

function parseWibDateTime(raw: unknown, fallback = new Date()): Date {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  // Handle YYYY-MM-DDTHH:mm from datetime-local input as WIB (+07:00)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}:00+07:00`);
    return Number.isNaN(parsed.getTime()) ? fallback : parsed;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T09:00:00+07:00`);
    return Number.isNaN(parsed.getTime()) ? fallback : parsed;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function parseWibExpiryDate(raw: unknown): Date | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T23:59:59+07:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export async function GET(request: Request) {
  const auth = await requirePermission(PERMISSIONS.INVENTORY_MANAGE);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const itemId = searchParams.get("itemId")?.trim() || undefined;
  const limitParam = Number(searchParams.get("limit") || "120");
  const movementLimit = Number.isFinite(limitParam)
    ? Math.min(500, Math.max(20, Math.round(limitParam)))
    : 120;

  try {
    const data = await getInventoryDashboardData({
      movementLimit,
      itemId,
    });
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/inventory error:", err);
    return NextResponse.json(
      { error: "Gagal memuat data inventori gudang." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.INVENTORY_MANAGE);
  if (auth.error) return auth.error;
  const { session } = auth;

  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const category = String(body.category || "BAHAN_BAKU").trim();
    const unit = String(body.unit || "kg").trim();

    if (!name) {
      return NextResponse.json(
        { error: "Nama barang atau peralatan wajib diisi." },
        { status: 400 }
      );
    }

    const validCategories = new Set<string>(INVENTORY_CATEGORIES.map((c) => c.value));
    if (!validCategories.has(category)) {
      return NextResponse.json(
        { error: "Kategori barang tidak valid." },
        { status: 400 }
      );
    }

    if (!unit) {
      return NextResponse.json(
        { error: "Satuan barang wajib diisi." },
        { status: 400 }
      );
    }

    const isAsset = category === "PERALATAN_ASET";
    const minStock = Math.max(0, roundQty(Number(body.minStock) || 0));
    const estDailyRaw = Number(body.estimatedDailyUsage);
    const estimatedDailyUsage =
      !isAsset && Number.isFinite(estDailyRaw) && estDailyRaw > 0
        ? roundQty(estDailyRaw)
        : null;

    const hasExpiry = isAsset ? false : Boolean(body.hasExpiry);
    const storageLocation = body.storageLocation
      ? String(body.storageLocation).trim()
      : null;
    const assetCondition = isAsset
      ? String(body.assetCondition || "BAIK").trim()
      : null;
    const notes = body.notes ? String(body.notes).trim() : null;

    const customSku = body.sku ? String(body.sku).trim().toUpperCase() : "";
    const sku = customSku || (await generateNextInventorySku(category));

    const duplicateSku = await prisma.inventoryItem.findUnique({
      where: { sku },
      select: { id: true },
    });
    if (duplicateSku) {
      return NextResponse.json(
        { error: `Kode SKU "${sku}" sudah digunakan barang lain.` },
        { status: 409 }
      );
    }

    // Optional initial inbound stock in the same creation flow
    const initialQtyRaw = Number(body.initialQty);
    const initialQty =
      Number.isFinite(initialQtyRaw) && initialQtyRaw > 0
        ? roundQty(initialQtyRaw)
        : 0;

    const receivedAt = parseWibDateTime(body.receivedAt);
    const expiryDate = hasExpiry ? parseWibExpiryDate(body.expiryDate) : null;
    const supplierName = body.supplierName
      ? String(body.supplierName).trim()
      : null;
    const priceRaw = Number(body.purchasePriceTotal);
    const purchasePriceTotal =
      Number.isFinite(priceRaw) && priceRaw >= 0 ? Math.round(priceRaw) : null;
    const batchCodeInput = body.batchCode ? String(body.batchCode).trim() : "";
    const inboundNotes = body.inboundNotes
      ? String(body.inboundNotes).trim()
      : notes;

    const createdItem = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.create({
        data: {
          sku,
          name,
          category,
          unit,
          currentStock: initialQty,
          minStock,
          estimatedDailyUsage,
          hasExpiry,
          storageLocation,
          assetCondition,
          notes,
          isActive: true,
        },
      });

      if (initialQty > 0) {
        const batchCode = batchCodeInput || generateBatchCode(receivedAt);
        const unitCost =
          purchasePriceTotal !== null && initialQty > 0
            ? purchasePriceTotal / initialQty
            : null;

        const batch = await tx.inventoryBatch.create({
          data: {
            itemId: item.id,
            batchCode,
            supplierName,
            initialQty,
            remainingQty: initialQty,
            unitCost,
            purchasePriceTotal,
            receivedAt,
            expiryDate,
            notes: inboundNotes,
            createdByName: session.fullName,
          },
        });

        await tx.inventoryMovement.create({
          data: {
            itemId: item.id,
            batchId: batch.id,
            movementType: "IN",
            quantity: initialQty,
            signedChange: initialQty,
            stockBefore: 0,
            stockAfter: initialQty,
            occurredAt: receivedAt,
            supplierName,
            purchasePriceTotal,
            expiryDate,
            notes:
              inboundNotes ||
              `Stok awal masuk (${batchCode})${
                supplierName ? ` dari ${supplierName}` : ""
              }`,
            actorUserId: session.userId,
            actorName: session.fullName,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: session.userId,
          action: "INVENTORY_ITEM_CREATE",
          targetType: "InventoryItem",
          targetId: item.id,
          details: JSON.stringify({
            sku: item.sku,
            name: item.name,
            category: item.category,
            initialQty,
            unit: item.unit,
          }),
        },
      });

      return item;
    });

    return NextResponse.json({ item: createdItem }, { status: 201 });
  } catch (err) {
    console.error("POST /api/inventory error:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan barang inventori baru." },
      { status: 500 }
    );
  }
}
