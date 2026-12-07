import { prisma } from "./prisma";
import { getOperationalDateWib } from "./format";
import {
  formatQty,
  INVENTORY_CATEGORIES,
  roundQty,
  type DepletionForecastDto,
  type InventoryBatchDto,
  type InventoryDashboardData,
  type InventoryItemDto,
  type InventoryMovementDto,
} from "./inventory-shared";

export {
  formatQty,
  INVENTORY_CATEGORIES,
  roundQty,
  type DepletionForecastDto,
  type InventoryBatchDto,
  type InventoryDashboardData,
  type InventoryItemDto,
  type InventoryMovementDto,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const FORECAST_WINDOW_DAYS = 90;

export function generateSkuPrefix(category: string): string {
  switch (category) {
    case "BAHAN_BAKU":
      return "INV-BB";
    case "KEMASAN":
      return "INV-KM";
    case "PERALATAN_ASET":
      return "INV-AS";
    default:
      return "INV-OP";
  }
}

export async function generateNextInventorySku(category: string): Promise<string> {
  const prefix = generateSkuPrefix(category);
  const existing = await prisma.inventoryItem.findMany({
    where: { sku: { startsWith: `${prefix}-` } },
    select: { sku: true },
  });

  let maxSeq = 0;
  for (const row of existing) {
    const parts = row.sku.split("-");
    const num = Number.parseInt(parts[parts.length - 1] || "0", 10);
    if (Number.isFinite(num) && num > maxSeq) {
      maxSeq = num;
    }
  }
  return `${prefix}-${String(maxSeq + 1).padStart(3, "0")}`;
}

export function generateBatchCode(now = new Date()): string {
  const dateStr = getOperationalDateWib(now).replace(/-/g, "").slice(2);
  const rand = Math.floor(100 + Math.random() * 900);
  return `PO-${dateStr}-${rand}`;
}

export async function getInventoryDashboardData(options?: {
  movementLimit?: number;
  itemId?: string;
}): Promise<InventoryDashboardData> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - FORECAST_WINDOW_DAYS * DAY_MS);
  const movementLimit = options?.movementLimit ?? 100;

  const [itemsRaw, recentMovementsRaw, usageMovementsWindow] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { isActive: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      include: {
        batches: {
          orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
        },
      },
    }),
    prisma.inventoryMovement.findMany({
      where: options?.itemId ? { itemId: options.itemId } : undefined,
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: movementLimit,
      include: {
        item: {
          select: {
            sku: true,
            name: true,
            category: true,
            unit: true,
          },
        },
        batch: {
          select: {
            batchCode: true,
          },
        },
      },
    }),
    prisma.inventoryMovement.findMany({
      where: {
        movementType: { in: ["OUT_USAGE", "OUT_WASTE"] },
        occurredAt: { gte: windowStart },
      },
      select: {
        itemId: true,
        quantity: true,
        occurredAt: true,
      },
    }),
  ]);

  const usageByItem = new Map<string, number>();
  for (const mov of usageMovementsWindow) {
    usageByItem.set(mov.itemId, roundQty((usageByItem.get(mov.itemId) || 0) + mov.quantity));
  }

  let totalAssetUnits = 0;
  let estimatedTotalValue = 0;
  let lowStockCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;

  const items: InventoryItemDto[] = itemsRaw.map((item) => {
    const isAsset = item.category === "PERALATAN_ASET";
    if (isAsset) {
      totalAssetUnits = roundQty(totalAssetUnits + item.currentStock);
    }

    const isLowStock = item.minStock > 0 && item.currentStock <= item.minStock;
    if (isLowStock) lowStockCount += 1;

    const activeBatchesSorted = item.batches
      .filter((b) => b.remainingQty > 0.0001)
      .sort((a, b) => {
        if (a.expiryDate && b.expiryDate) {
          return a.expiryDate.getTime() - b.expiryDate.getTime();
        }
        if (a.expiryDate && !b.expiryDate) return -1;
        if (!a.expiryDate && b.expiryDate) return 1;
        return a.receivedAt.getTime() - b.receivedAt.getTime();
      });

    let itemStockValue = 0;
    let totalInboundQty = 0;
    let earliestInboundMs = item.createdAt.getTime();

    for (const b of item.batches) {
      totalInboundQty = roundQty(totalInboundQty + b.initialQty);
      if (b.receivedAt.getTime() < earliestInboundMs) {
        earliestInboundMs = b.receivedAt.getTime();
      }
      if (b.remainingQty > 0) {
        const unitCost =
          b.unitCost !== null
            ? b.unitCost
            : b.purchasePriceTotal !== null && b.initialQty > 0
            ? b.purchasePriceTotal / b.initialQty
            : 0;
        itemStockValue += b.remainingQty * unitCost;
      }
    }

    const roundedItemValue = Math.round(itemStockValue);
    estimatedTotalValue += roundedItemValue;

    const totalUsedQty = Math.max(0, roundQty(totalInboundQty - item.currentStock));

    let nearestExpiryDate: Date | null = null;
    let daysUntilNearestExpiry: number | null = null;
    let expiredStockQty = 0;
    let expiringSoonQty = 0;

    if (!isAsset && item.hasExpiry) {
      for (const b of activeBatchesSorted) {
        if (!b.expiryDate) continue;
        const diffDays = Math.ceil((b.expiryDate.getTime() - now.getTime()) / DAY_MS);
        if (nearestExpiryDate === null || b.expiryDate < nearestExpiryDate) {
          nearestExpiryDate = b.expiryDate;
          daysUntilNearestExpiry = diffDays;
        }
        if (diffDays < 0) {
          expiredStockQty = roundQty(expiredStockQty + b.remainingQty);
        } else if (diffDays <= 30) {
          expiringSoonQty = roundQty(expiringSoonQty + b.remainingQty);
        }
      }
    }

    let expiryStatus: InventoryItemDto["expiryStatus"] = "NONE";
    if (!isAsset && item.hasExpiry && nearestExpiryDate !== null && daysUntilNearestExpiry !== null) {
      if (expiredStockQty > 0 || daysUntilNearestExpiry < 0) {
        expiryStatus = "EXPIRED";
        expiredCount += 1;
      } else if (daysUntilNearestExpiry <= 14) {
        expiryStatus = "CRITICAL";
        expiringSoonCount += 1;
      } else if (daysUntilNearestExpiry <= 30) {
        expiryStatus = "WARNING";
        expiringSoonCount += 1;
      } else {
        expiryStatus = "SAFE";
      }
    }

    let depletion: DepletionForecastDto | null = null;
    if (!isAsset) {
      const usedInWindow = usageByItem.get(item.id) || 0;
      const trackingStartMs = Math.max(windowStart.getTime(), earliestInboundMs);
      const elapsedDaysRaw = (now.getTime() - trackingStartMs) / DAY_MS;
      const observedDays = Math.max(1, Math.round(elapsedDaysRaw));

      if (usedInWindow > 0) {
        const avgDaily = usedInWindow / observedDays;
        const avgMonthly = avgDaily * 30;
        const daysLeft =
          item.currentStock <= 0 ? 0 : Math.ceil(item.currentStock / avgDaily);
        const estEmpty =
          item.currentStock <= 0
            ? now
            : new Date(now.getTime() + daysLeft * DAY_MS);
        const willExpireBeforeEmpty =
          nearestExpiryDate !== null &&
          item.currentStock > 0 &&
          estEmpty.getTime() > nearestExpiryDate.getTime();

        depletion = {
          source: "ACTUAL_LOG",
          observedDays,
          totalUsedInWindow: roundQty(usedInWindow),
          avgDailyUsage: roundQty(avgDaily),
          avgMonthlyUsage: roundQty(avgMonthly),
          daysUntilEmpty: daysLeft,
          estimatedEmptyDate: estEmpty.toISOString(),
          willExpireBeforeEmpty,
        };
      } else if (item.estimatedDailyUsage && item.estimatedDailyUsage > 0) {
        const avgDaily = item.estimatedDailyUsage;
        const daysLeft =
          item.currentStock <= 0 ? 0 : Math.ceil(item.currentStock / avgDaily);
        const estEmpty =
          item.currentStock <= 0
            ? now
            : new Date(now.getTime() + daysLeft * DAY_MS);
        const willExpireBeforeEmpty =
          nearestExpiryDate !== null &&
          item.currentStock > 0 &&
          estEmpty.getTime() > nearestExpiryDate.getTime();

        depletion = {
          source: "MANUAL_ESTIMATE",
          observedDays,
          totalUsedInWindow: 0,
          avgDailyUsage: roundQty(avgDaily),
          avgMonthlyUsage: roundQty(avgDaily * 30),
          daysUntilEmpty: daysLeft,
          estimatedEmptyDate: estEmpty.toISOString(),
          willExpireBeforeEmpty,
        };
      } else {
        depletion = {
          source: "NO_DATA",
          observedDays,
          totalUsedInWindow: 0,
          avgDailyUsage: null,
          avgMonthlyUsage: null,
          daysUntilEmpty: null,
          estimatedEmptyDate: null,
          willExpireBeforeEmpty: false,
        };
      }
    }

    const activeBatches: InventoryBatchDto[] = activeBatchesSorted.map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      supplierName: b.supplierName,
      initialQty: roundQty(b.initialQty),
      remainingQty: roundQty(b.remainingQty),
      unitCost: b.unitCost !== null ? Math.round(b.unitCost) : null,
      purchasePriceTotal:
        b.purchasePriceTotal !== null ? Math.round(b.purchasePriceTotal) : null,
      receivedAt: b.receivedAt.toISOString(),
      expiryDate: b.expiryDate ? b.expiryDate.toISOString() : null,
      daysUntilExpiry: b.expiryDate
        ? Math.ceil((b.expiryDate.getTime() - now.getTime()) / DAY_MS)
        : null,
      notes: b.notes,
      createdByName: b.createdByName,
    }));

    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      unit: item.unit,
      currentStock: roundQty(item.currentStock),
      minStock: roundQty(item.minStock),
      isLowStock,
      estimatedDailyUsage: item.estimatedDailyUsage
        ? roundQty(item.estimatedDailyUsage)
        : null,
      hasExpiry: isAsset ? false : item.hasExpiry,
      storageLocation: item.storageLocation,
      assetCondition: isAsset ? item.assetCondition || "BAIK" : null,
      notes: item.notes,
      isActive: item.isActive,
      estimatedStockValue: roundedItemValue,
      totalInboundQty: roundQty(totalInboundQty),
      totalUsedQty,
      nearestExpiryDate: nearestExpiryDate ? nearestExpiryDate.toISOString() : null,
      daysUntilNearestExpiry,
      expiredStockQty,
      expiringSoonQty,
      expiryStatus,
      depletion,
      activeBatches,
      updatedAt: item.updatedAt.toISOString(),
    };
  });

  const currentMonthPrefix = getOperationalDateWib(now).slice(0, 7);
  let movementsThisMonthCount = 0;

  const recentMovements: InventoryMovementDto[] = recentMovementsRaw.map((m) => {
    if (getOperationalDateWib(m.occurredAt).startsWith(currentMonthPrefix)) {
      movementsThisMonthCount += 1;
    }

    let batchAllocations: { batchId?: string; batchCode: string; qty: number }[] = [];
    if (m.batchAllocationJson) {
      try {
        const parsed = JSON.parse(m.batchAllocationJson);
        if (Array.isArray(parsed)) {
          batchAllocations = parsed.map((entry) => ({
            batchId: entry.batchId ? String(entry.batchId) : undefined,
            batchCode: String(entry.batchCode || "-"),
            qty: roundQty(Number(entry.qty) || 0),
          }));
        }
      } catch {
        batchAllocations = [];
      }
    }

    return {
      id: m.id,
      itemId: m.itemId,
      itemSku: m.item.sku,
      itemName: m.item.name,
      itemCategory: m.item.category,
      itemUnit: m.item.unit,
      batchId: m.batchId,
      batchCode: m.batch?.batchCode || null,
      movementType: m.movementType,
      quantity: roundQty(m.quantity),
      signedChange: roundQty(m.signedChange),
      stockBefore: roundQty(m.stockBefore),
      stockAfter: roundQty(m.stockAfter),
      occurredAt: m.occurredAt.toISOString(),
      supplierName: m.supplierName,
      purchasePriceTotal:
        m.purchasePriceTotal !== null ? Math.round(m.purchasePriceTotal) : null,
      expiryDate: m.expiryDate ? m.expiryDate.toISOString() : null,
      usagePurpose: m.usagePurpose,
      recipientName: m.recipientName,
      batchAllocations,
      notes: m.notes,
      actorName: m.actorName,
      createdAt: m.createdAt.toISOString(),
    };
  });

  return {
    summary: {
      totalItems: items.length,
      totalAssetUnits,
      estimatedTotalValue,
      lowStockCount,
      expiringSoonCount,
      expiredCount,
      movementsThisMonthCount,
    },
    items,
    recentMovements,
  };
}
