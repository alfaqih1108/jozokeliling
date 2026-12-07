import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { formatQty, generateBatchCode, roundQty } from "@/lib/inventory";

function parseWibDateTime(raw: unknown, fallback = new Date()): Date {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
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

class ValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.INVENTORY_MANAGE);
  if (auth.error) return auth.error;
  const { session } = auth;

  try {
    const body = await request.json();
    const itemId = String(body.itemId || "").trim();
    const movementType = String(body.movementType || "").trim();

    if (!itemId) {
      return NextResponse.json(
        { error: "Barang inventori wajib dipilih." },
        { status: 400 }
      );
    }

    if (!["IN", "OUT_USAGE", "OUT_WASTE", "ADJUSTMENT"].includes(movementType)) {
      return NextResponse.json(
        { error: "Jenis transaksi inventori tidak valid." },
        { status: 400 }
      );
    }

    const occurredAt = parseWibDateTime(body.occurredAt);
    const notes = body.notes ? String(body.notes).trim() : null;

    const movement = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({
        where: { id: itemId },
        include: {
          batches: true,
        },
      });

      if (!item || !item.isActive) {
        throw new ValidationError("Barang inventori tidak ditemukan.", 404);
      }

      const stockBefore = roundQty(item.currentStock);

      // 1. INBOUND / PO SUPPLIER
      if (movementType === "IN") {
        const qtyRaw = Number(body.quantity);
        if (!Number.isFinite(qtyRaw) || qtyRaw <= 0) {
          throw new ValidationError("Jumlah barang masuk harus lebih dari 0.");
        }
        const quantity = roundQty(qtyRaw);
        const stockAfter = roundQty(stockBefore + quantity);

        const supplierName = body.supplierName
          ? String(body.supplierName).trim()
          : null;
        const priceRaw = Number(body.purchasePriceTotal);
        const purchasePriceTotal =
          body.purchasePriceTotal !== undefined &&
          body.purchasePriceTotal !== "" &&
          body.purchasePriceTotal !== null &&
          Number.isFinite(priceRaw) &&
          priceRaw >= 0
            ? Math.round(priceRaw)
            : null;
        const unitCost =
          purchasePriceTotal !== null && quantity > 0
            ? purchasePriceTotal / quantity
            : null;

        const isAsset = item.category === "PERALATAN_ASET";
        const expiryDate =
          !isAsset && item.hasExpiry ? parseWibExpiryDate(body.expiryDate) : null;

        const batchCodeInput = body.batchCode ? String(body.batchCode).trim() : "";
        const batchCode = batchCodeInput || generateBatchCode(occurredAt);

        const batch = await tx.inventoryBatch.create({
          data: {
            itemId: item.id,
            batchCode,
            supplierName,
            initialQty: quantity,
            remainingQty: quantity,
            unitCost,
            purchasePriceTotal,
            receivedAt: occurredAt,
            expiryDate,
            notes,
            createdByName: session.fullName,
          },
        });

        await tx.inventoryItem.update({
          where: { id: item.id },
          data: { currentStock: stockAfter },
        });

        const createdMov = await tx.inventoryMovement.create({
          data: {
            itemId: item.id,
            batchId: batch.id,
            movementType: "IN",
            quantity,
            signedChange: quantity,
            stockBefore,
            stockAfter,
            occurredAt,
            supplierName,
            purchasePriceTotal,
            expiryDate,
            notes,
            actorUserId: session.userId,
            actorName: session.fullName,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: session.userId,
            action: "INVENTORY_INBOUND",
            targetType: "InventoryItem",
            targetId: item.id,
            details: JSON.stringify({
              sku: item.sku,
              name: item.name,
              batchCode,
              quantity,
              unit: item.unit,
              supplierName,
            }),
          },
        });

        return createdMov;
      }

      // 2. OUTBOUND USAGE / WASTE (FEFO or Specific Batch)
      if (movementType === "OUT_USAGE" || movementType === "OUT_WASTE") {
        const qtyRaw = Number(body.quantity);
        if (!Number.isFinite(qtyRaw) || qtyRaw <= 0) {
          throw new ValidationError("Jumlah pengambilan barang harus lebih dari 0.");
        }
        const quantity = roundQty(qtyRaw);

        if (quantity > stockBefore + 0.0001) {
          throw new ValidationError(
            `Stok tidak mencukupi. Sisa stok saat ini ${formatQty(stockBefore)} ${item.unit}.`
          );
        }

        const usagePurpose = body.usagePurpose
          ? String(body.usagePurpose).trim()
          : movementType === "OUT_WASTE"
          ? "Barang Rusak / Tumpah / Expired"
          : "Pemakaian Operasional / Produksi";

        const recipientName = body.recipientName
          ? String(body.recipientName).trim()
          : null;

        const targetBatchId =
          body.batchId && body.batchId !== "AUTO_FEFO"
            ? String(body.batchId).trim()
            : null;

        const activeBatches = item.batches
          .filter((b) => b.remainingQty > 0.0001)
          .sort((a, b) => {
            if (a.expiryDate && b.expiryDate) {
              return a.expiryDate.getTime() - b.expiryDate.getTime();
            }
            if (a.expiryDate && !b.expiryDate) return -1;
            if (!a.expiryDate && b.expiryDate) return 1;
            return a.receivedAt.getTime() - b.receivedAt.getTime();
          });

        const allocations: { batchId: string; batchCode: string; qty: number }[] = [];

        if (targetBatchId) {
          const chosen = activeBatches.find((b) => b.id === targetBatchId);
          if (!chosen) {
            throw new ValidationError("Batch yang dipilih tidak ditemukan atau sudah habis.");
          }
          if (quantity > chosen.remainingQty + 0.0001) {
            throw new ValidationError(
              `Sisa pada batch ${chosen.batchCode} hanya ${formatQty(chosen.remainingQty)} ${item.unit}. Pilih mode Otomatis FEFO untuk memotong lintas batch.`
            );
          }
          const nextBatchRem = Math.max(0, roundQty(chosen.remainingQty - quantity));
          await tx.inventoryBatch.update({
            where: { id: chosen.id },
            data: { remainingQty: nextBatchRem },
          });
          allocations.push({
            batchId: chosen.id,
            batchCode: chosen.batchCode,
            qty: quantity,
          });
        } else {
          let remainingToDeduct = quantity;
          for (const batch of activeBatches) {
            if (remainingToDeduct <= 0.0001) break;
            const deduct = roundQty(Math.min(batch.remainingQty, remainingToDeduct));
            if (deduct <= 0) continue;
            const nextBatchRem = Math.max(0, roundQty(batch.remainingQty - deduct));
            await tx.inventoryBatch.update({
              where: { id: batch.id },
              data: { remainingQty: nextBatchRem },
            });
            allocations.push({
              batchId: batch.id,
              batchCode: batch.batchCode,
              qty: deduct,
            });
            remainingToDeduct = roundQty(remainingToDeduct - deduct);
          }
        }

        const stockAfter = Math.max(0, roundQty(stockBefore - quantity));
        await tx.inventoryItem.update({
          where: { id: item.id },
          data: { currentStock: stockAfter },
        });

        const createdMov = await tx.inventoryMovement.create({
          data: {
            itemId: item.id,
            batchId: allocations.length === 1 ? allocations[0].batchId : null,
            movementType,
            quantity,
            signedChange: -quantity,
            stockBefore,
            stockAfter,
            occurredAt,
            usagePurpose,
            recipientName,
            batchAllocationJson:
              allocations.length > 0 ? JSON.stringify(allocations) : null,
            notes,
            actorUserId: session.userId,
            actorName: session.fullName,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: session.userId,
            action: "INVENTORY_OUTBOUND",
            targetType: "InventoryItem",
            targetId: item.id,
            details: JSON.stringify({
              sku: item.sku,
              name: item.name,
              movementType,
              quantity,
              stockBefore,
              stockAfter,
              usagePurpose,
              recipientName,
            }),
          },
        });

        return createdMov;
      }

      // 3. STOCK OPNAME / ADJUSTMENT
      const actualRaw = Number(body.actualStock);
      if (!Number.isFinite(actualRaw) || actualRaw < 0) {
        throw new ValidationError(" Angka stok fisik aktual tidak valid.");
      }
      const actualStock = roundQty(actualRaw);
      const diff = roundQty(actualStock - stockBefore);

      if (Math.abs(diff) < 0.0001) {
        throw new ValidationError("Stok fisik aktual sudah sama dengan saldo sistem.");
      }

      const allocations: { batchId: string; batchCode: string; qty: number }[] = [];

      if (diff < 0) {
        let remainingToDeduct = Math.abs(diff);
        const activeBatches = item.batches
          .filter((b) => b.remainingQty > 0.0001)
          .sort((a, b) => {
            if (a.expiryDate && b.expiryDate) {
              return a.expiryDate.getTime() - b.expiryDate.getTime();
            }
            if (a.expiryDate && !b.expiryDate) return -1;
            if (!a.expiryDate && b.expiryDate) return 1;
            return a.receivedAt.getTime() - b.receivedAt.getTime();
          });

        for (const batch of activeBatches) {
          if (remainingToDeduct <= 0.0001) break;
          const deduct = roundQty(Math.min(batch.remainingQty, remainingToDeduct));
          if (deduct <= 0) continue;
          await tx.inventoryBatch.update({
            where: { id: batch.id },
            data: { remainingQty: Math.max(0, roundQty(batch.remainingQty - deduct)) },
          });
          allocations.push({
            batchId: batch.id,
            batchCode: batch.batchCode,
            qty: deduct,
          });
          remainingToDeduct = roundQty(remainingToDeduct - deduct);
        }
      } else {
        const adjBatchCode = `OPN-${generateBatchCode(occurredAt).slice(3)}`;
        const adjBatch = await tx.inventoryBatch.create({
          data: {
            itemId: item.id,
            batchCode: adjBatchCode,
            supplierName: "Penyesuaian Stock Opname",
            initialQty: diff,
            remainingQty: diff,
            receivedAt: occurredAt,
            notes: notes || "Penambahan selisih positif stock opname",
            createdByName: session.fullName,
          },
        });
        allocations.push({
          batchId: adjBatch.id,
          batchCode: adjBatch.batchCode,
          qty: diff,
        });
      }

      await tx.inventoryItem.update({
        where: { id: item.id },
        data: { currentStock: actualStock },
      });

      const createdMov = await tx.inventoryMovement.create({
        data: {
          itemId: item.id,
          batchId: allocations.length === 1 ? allocations[0].batchId : null,
          movementType: "ADJUSTMENT",
          quantity: Math.abs(diff),
          signedChange: diff,
          stockBefore,
          stockAfter: actualStock,
          occurredAt,
          usagePurpose: "Koreksi Stock Opname Fisik",
          batchAllocationJson:
            allocations.length > 0 ? JSON.stringify(allocations) : null,
          notes: notes || "Penyesuaian hasil hitung fisik gudang",
          actorUserId: session.userId,
          actorName: session.fullName,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: session.userId,
          action: "INVENTORY_ADJUSTMENT",
          targetType: "InventoryItem",
          targetId: item.id,
          details: JSON.stringify({
            sku: item.sku,
            name: item.name,
            stockBefore,
            stockAfter: actualStock,
            signedChange: diff,
          }),
        },
      });

      return createdMov;
    });

    return NextResponse.json({ movement }, { status: 201 });
  } catch (err) {
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/inventory/movements error:", err);
    return NextResponse.json(
      { error: "Gagal memproses transaksi mutasi stok gudang." },
      { status: 500 }
    );
  }
}
