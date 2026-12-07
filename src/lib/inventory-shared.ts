export const INVENTORY_CATEGORIES = [
  {
    value: "BAHAN_BAKU",
    label: "Bahan Baku (Kopi, Susu, Sirup)",
    shortLabel: "Bahan Baku",
    supportsDepletion: true,
    defaultHasExpiry: true,
  },
  {
    value: "KEMASAN",
    label: "Kemasan & Cup (Packaging)",
    shortLabel: "Kemasan",
    supportsDepletion: true,
    defaultHasExpiry: false,
  },
  {
    value: "PERALATAN_ASET",
    label: "Peralatan & Aset Operasional",
    shortLabel: "Peralatan / Aset",
    supportsDepletion: false,
    defaultHasExpiry: false,
  },
  {
    value: "LAINNYA",
    label: "Operasional Lainnya",
    shortLabel: "Lainnya",
    supportsDepletion: true,
    defaultHasExpiry: false,
  },
] as const;

export type InventoryCategoryKey = (typeof INVENTORY_CATEGORIES)[number]["value"];

export const ASSET_CONDITIONS = [
  { value: "BAIK", label: "Baik / Siap Pakai" },
  { value: "PERLU_SERVIS", label: "Perlu Servis / Kalibrasi" },
  { value: "RUSAK", label: "Rusak / Tidak Aktif" },
] as const;

export const INVENTORY_UNITS = [
  "kg",
  "gram",
  "liter",
  "ml",
  "pcs",
  "pack",
  "box",
  "unit",
] as const;

export function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatQty(value: number): string {
  const rounded = roundQty(value);
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(rounded);
}

export interface InventoryBatchDto {
  id: string;
  batchCode: string;
  supplierName: string | null;
  initialQty: number;
  remainingQty: number;
  unitCost: number | null;
  purchasePriceTotal: number | null;
  receivedAt: string;
  expiryDate: string | null;
  daysUntilExpiry: number | null;
  notes: string | null;
  createdByName: string | null;
}

export interface DepletionForecastDto {
  source: "ACTUAL_LOG" | "MANUAL_ESTIMATE" | "NO_DATA";
  observedDays: number;
  totalUsedInWindow: number;
  avgDailyUsage: number | null;
  avgMonthlyUsage: number | null;
  daysUntilEmpty: number | null;
  estimatedEmptyDate: string | null;
  willExpireBeforeEmpty: boolean;
}

export interface InventoryItemDto {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minStock: number;
  isLowStock: boolean;
  estimatedDailyUsage: number | null;
  hasExpiry: boolean;
  storageLocation: string | null;
  assetCondition: string | null;
  notes: string | null;
  isActive: boolean;
  estimatedStockValue: number;
  totalInboundQty: number;
  totalUsedQty: number;
  nearestExpiryDate: string | null;
  daysUntilNearestExpiry: number | null;
  expiredStockQty: number;
  expiringSoonQty: number;
  expiryStatus: "EXPIRED" | "CRITICAL" | "WARNING" | "SAFE" | "NONE";
  depletion: DepletionForecastDto | null;
  activeBatches: InventoryBatchDto[];
  updatedAt: string;
}

export interface InventoryMovementDto {
  id: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  itemCategory: string;
  itemUnit: string;
  batchId: string | null;
  batchCode: string | null;
  movementType: string;
  quantity: number;
  signedChange: number;
  stockBefore: number;
  stockAfter: number;
  occurredAt: string;
  supplierName: string | null;
  purchasePriceTotal: number | null;
  expiryDate: string | null;
  usagePurpose: string | null;
  recipientName: string | null;
  batchAllocations: { batchId?: string; batchCode: string; qty: number }[];
  notes: string | null;
  actorName: string;
  createdAt: string;
}

export interface InventoryDashboardData {
  summary: {
    totalItems: number;
    totalAssetUnits: number;
    estimatedTotalValue: number;
    lowStockCount: number;
    expiringSoonCount: number;
    expiredCount: number;
    movementsThisMonthCount: number;
  };
  items: InventoryItemDto[];
  recentMovements: InventoryMovementDto[];
}
