"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  Download,
  History,
  Layers,
  MapPin,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  Warehouse,
  Wrench,
  X,
} from "lucide-react";
import { formatDateTimeId, formatRupiah } from "@/lib/format";
import {
  ASSET_CONDITIONS,
  formatQty,
  INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  type InventoryDashboardData,
  type InventoryItemDto,
} from "@/lib/inventory-shared";

function getNowWibDateTimeLocal(): string {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return nowWib.toISOString().slice(0, 16);
}

function formatDateOnlyWib(value: string | null | undefined): string {
  if (!value) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function getCategoryLabel(category: string): string {
  const found = INVENTORY_CATEGORIES.find((c) => c.value === category);
  return found ? found.shortLabel : category;
}

function getCategoryBadgeClass(category: string): string {
  switch (category) {
    case "BAHAN_BAKU":
      return "bg-[#183D5D]/10 text-[#183D5D] border-[#183D5D]/20";
    case "KEMASAN":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "PERALATAN_ASET":
      return "bg-indigo-50 text-indigo-800 border-indigo-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function getAssetConditionBadge(condition: string | null) {
  switch (condition) {
    case "PERLU_SERVIS":
      return {
        label: "Perlu Servis",
        cls: "bg-amber-100 text-amber-800 border-amber-300",
      };
    case "RUSAK":
      return {
        label: "Rusak / Nonaktif",
        cls: "bg-red-100 text-red-800 border-red-300",
      };
    default:
      return {
        label: "Kondisi Baik",
        cls: "bg-emerald-100 text-emerald-800 border-emerald-300",
      };
  }
}

function getMovementBadge(movementType: string) {
  switch (movementType) {
    case "IN":
      return {
        label: "BARANG MASUK / PO",
        cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
      };
    case "OUT_USAGE":
      return {
        label: "PEMAKAIAN / AMBIL",
        cls: "bg-[#C22026]/10 text-[#C22026] border-[#C22026]/20",
      };
    case "OUT_WASTE":
      return {
        label: "RUSAK / EXPIRED",
        cls: "bg-amber-100 text-amber-800 border-amber-300",
      };
    default:
      return {
        label: "OPNAME FISIK",
        cls: "bg-sky-100 text-sky-800 border-sky-200",
      };
  }
}

export function WarehouseInventoryClient({
  initialData,
}: {
  initialData: InventoryDashboardData;
}) {
  const [data, setData] = useState<InventoryDashboardData>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<"ITEMS" | "MOVEMENTS">("ITEMS");

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [alertOnly, setAlertOnly] = useState(false);
  const [logItemFilter, setLogItemFilter] = useState<string>("ALL");
  const [logTypeFilter, setLogTypeFilter] = useState<string>("ALL");

  // Feedback banner
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Modal 1: Create New Item (+ optional initial supplier inbound)
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSku, setNewSku] = useState("");
  const [newCategory, setNewCategory] = useState<string>("BAHAN_BAKU");
  const [newUnit, setNewUnit] = useState<string>("kg");
  const [newMinStock, setNewMinStock] = useState<string>("0");
  const [newEstDaily, setNewEstDaily] = useState<string>("");
  const [newHasExpiry, setNewHasExpiry] = useState<boolean>(true);
  const [newStorageLocation, setNewStorageLocation] = useState("");
  const [newAssetCondition, setNewAssetCondition] = useState<string>("BAIK");
  const [newNotes, setNewNotes] = useState("");
  const [withInitialStock, setWithInitialStock] = useState<boolean>(true);
  const [initQty, setInitQty] = useState<string>("");
  const [initReceivedAt, setInitReceivedAt] = useState<string>(() =>
    getNowWibDateTimeLocal()
  );
  const [initSupplier, setInitSupplier] = useState("");
  const [initBatchCode, setInitBatchCode] = useState("");
  const [initPriceTotal, setInitPriceTotal] = useState("");
  const [initExpiryDate, setInitExpiryDate] = useState("");
  const [savingCreate, setSavingCreate] = useState(false);

  // Modal 2: Edit Item Master
  const [editItem, setEditItem] = useState<InventoryItemDto | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("BAHAN_BAKU");
  const [editUnit, setEditUnit] = useState("kg");
  const [editMinStock, setEditMinStock] = useState("0");
  const [editEstDaily, setEditEstDaily] = useState("");
  const [editHasExpiry, setEditHasExpiry] = useState(true);
  const [editStorageLocation, setEditStorageLocation] = useState("");
  const [editAssetCondition, setEditAssetCondition] = useState("BAIK");
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Modal 3: Movement Modal (IN / OUT_USAGE / OUT_WASTE / ADJUSTMENT)
  const [movementModal, setMovementModal] = useState<{
    mode: "IN" | "OUT" | "ADJUSTMENT";
    defaultItemId: string;
  } | null>(null);
  const [movItemId, setMovItemId] = useState("");
  const [movOutSubtype, setMovOutSubtype] = useState<"OUT_USAGE" | "OUT_WASTE">(
    "OUT_USAGE"
  );
  const [movQuantity, setMovQuantity] = useState("");
  const [movActualStock, setMovActualStock] = useState("");
  const [movOccurredAt, setMovOccurredAt] = useState(() =>
    getNowWibDateTimeLocal()
  );
  const [movBatchId, setMovBatchId] = useState("AUTO_FEFO");
  const [movBatchCode, setMovBatchCode] = useState("");
  const [movSupplier, setMovSupplier] = useState("");
  const [movPriceTotal, setMovPriceTotal] = useState("");
  const [movExpiryDate, setMovExpiryDate] = useState("");
  const [movPurpose, setMovPurpose] = useState("Produksi Kopi Roastery & Kitchen");
  const [movRecipient, setMovRecipient] = useState("");
  const [movNotes, setMovNotes] = useState("");
  const [savingMovement, setSavingMovement] = useState(false);

  // Modal 4: Item Detail Drawer/Modal (Batches + Specific Item Ledger)
  const [detailItemId, setDetailItemId] = useState<string | null>(null);

  async function reloadData() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/inventory?limit=150", { cache: "no-store" });
      if (res.ok) {
        const json: InventoryDashboardData = await res.json();
        setData(json);
      }
    } finally {
      setRefreshing(false);
    }
  }

  const selectedMovItem = useMemo(
    () => data.items.find((i) => i.id === movItemId) || null,
    [data.items, movItemId]
  );

  const detailItem = useMemo(
    () => (detailItemId ? data.items.find((i) => i.id === detailItemId) || null : null),
    [data.items, detailItemId]
  );

  const detailMovements = useMemo(
    () =>
      detailItemId
        ? data.recentMovements.filter((m) => m.itemId === detailItemId)
        : [],
    [data.recentMovements, detailItemId]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.items.filter((item) => {
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) {
        return false;
      }
      if (alertOnly) {
        const hasEdWarning =
          item.expiryStatus === "EXPIRED" ||
          item.expiryStatus === "CRITICAL" ||
          item.expiryStatus === "WARNING" ||
          Boolean(item.depletion?.willExpireBeforeEmpty);
        const hasAssetIssue =
          item.category === "PERALATAN_ASET" &&
          item.assetCondition !== "BAIK";
        if (!item.isLowStock && !hasEdWarning && !hasAssetIssue) {
          return false;
        }
      }
      if (!q) return true;
      const supplierMatch = item.activeBatches.some((b) =>
        b.supplierName?.toLowerCase().includes(q)
      );
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.storageLocation && item.storageLocation.toLowerCase().includes(q)) ||
        supplierMatch
      );
    });
  }, [data.items, searchQuery, categoryFilter, alertOnly]);

  const filteredMovements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.recentMovements.filter((m) => {
      if (logItemFilter !== "ALL" && m.itemId !== logItemFilter) return false;
      if (logTypeFilter !== "ALL" && m.movementType !== logTypeFilter) return false;
      if (!q) return true;
      return (
        m.itemName.toLowerCase().includes(q) ||
        m.itemSku.toLowerCase().includes(q) ||
        (m.supplierName && m.supplierName.toLowerCase().includes(q)) ||
        (m.usagePurpose && m.usagePurpose.toLowerCase().includes(q)) ||
        (m.recipientName && m.recipientName.toLowerCase().includes(q)) ||
        (m.notes && m.notes.toLowerCase().includes(q)) ||
        (m.batchCode && m.batchCode.toLowerCase().includes(q))
      );
    });
  }, [data.recentMovements, logItemFilter, logTypeFilter, searchQuery]);

  function openCreateModal() {
    setNewName("");
    setNewSku("");
    setNewCategory("BAHAN_BAKU");
    setNewUnit("kg");
    setNewMinStock("0");
    setNewEstDaily("");
    setNewHasExpiry(true);
    setNewStorageLocation("");
    setNewAssetCondition("BAIK");
    setNewNotes("");
    setWithInitialStock(true);
    setInitQty("");
    setInitReceivedAt(getNowWibDateTimeLocal());
    setInitSupplier("");
    setInitBatchCode("");
    setInitPriceTotal("");
    setInitExpiryDate("");
    setCreateOpen(true);
  }

  function openEditModal(item: InventoryItemDto) {
    setEditItem(item);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditUnit(item.unit);
    setEditMinStock(String(item.minStock));
    setEditEstDaily(
      item.estimatedDailyUsage !== null ? String(item.estimatedDailyUsage) : ""
    );
    setEditHasExpiry(item.hasExpiry);
    setEditStorageLocation(item.storageLocation || "");
    setEditAssetCondition(item.assetCondition || "BAIK");
    setEditNotes(item.notes || "");
  }

  function openMovementModal(
    mode: "IN" | "OUT" | "ADJUSTMENT",
    itemId?: string
  ) {
    const chosenId = itemId || data.items[0]?.id || "";
    const chosenItem = data.items.find((i) => i.id === chosenId);
    setMovementModal({ mode, defaultItemId: chosenId });
    setMovItemId(chosenId);
    setMovOutSubtype("OUT_USAGE");
    setMovQuantity("");
    setMovActualStock(chosenItem ? String(chosenItem.currentStock) : "0");
    setMovOccurredAt(getNowWibDateTimeLocal());
    setMovBatchId("AUTO_FEFO");
    setMovBatchCode("");
    setMovSupplier(chosenItem?.activeBatches[0]?.supplierName || "");
    setMovPriceTotal("");
    setMovExpiryDate("");
    setMovPurpose(
      chosenItem?.category === "PERALATAN_ASET"
        ? "Penempatan / Pemakaian Aset Armada"
        : "Produksi Kopi Roastery & Kitchen"
    );
    setMovRecipient("");
    setMovNotes("");
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavingCreate(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          sku: newSku || undefined,
          category: newCategory,
          unit: newUnit,
          minStock: Number(newMinStock) || 0,
          estimatedDailyUsage: newEstDaily ? Number(newEstDaily) : null,
          hasExpiry: newCategory === "PERALATAN_ASET" ? false : newHasExpiry,
          storageLocation: newStorageLocation || null,
          assetCondition:
            newCategory === "PERALATAN_ASET" ? newAssetCondition : null,
          notes: newNotes || null,
          initialQty: withInitialStock && initQty ? Number(initQty) : 0,
          receivedAt: initReceivedAt,
          supplierName: initSupplier || null,
          batchCode: initBatchCode || undefined,
          purchasePriceTotal: initPriceTotal ? Number(initPriceTotal) : null,
          expiryDate: initExpiryDate || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          message: json.error || "Gagal menyimpan barang baru.",
        });
        return;
      }
      setCreateOpen(false);
      setFeedback({
        type: "success",
        message: `Barang "${newName}" berhasil ditambahkan ke gudang.`,
      });
      await reloadData();
    } catch {
      setFeedback({
        type: "error",
        message: "Terjadi gangguan koneksi saat menyimpan barang.",
      });
    } finally {
      setSavingCreate(false);
    }
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/inventory/${editItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          category: editCategory,
          unit: editUnit,
          minStock: Number(editMinStock) || 0,
          estimatedDailyUsage: editEstDaily ? Number(editEstDaily) : null,
          hasExpiry: editCategory === "PERALATAN_ASET" ? false : editHasExpiry,
          storageLocation: editStorageLocation || null,
          assetCondition:
            editCategory === "PERALATAN_ASET" ? editAssetCondition : null,
          notes: editNotes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          message: json.error || "Gagal memperbarui master barang.",
        });
        return;
      }
      setEditItem(null);
      setFeedback({
        type: "success",
        message: `Master barang "${editName}" berhasil diperbarui.`,
      });
      await reloadData();
    } catch {
      setFeedback({
        type: "error",
        message: "Terjadi kesalahan saat menyimpan perubahan.",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteItem(item: InventoryItemDto) {
    const ok = window.confirm(
      `Hapus barang "${item.name}" (${item.sku}) beserta seluruh riwayat batch & mutasinya?`
    );
    if (!ok) return;

    setFeedback(null);
    try {
      const res = await fetch(`/api/inventory/${item.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          message: json.error || "Gagal menghapus barang.",
        });
        return;
      }
      if (detailItemId === item.id) setDetailItemId(null);
      setFeedback({
        type: "success",
        message: `Barang "${item.name}" berhasil dihapus.`,
      });
      await reloadData();
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menghubungi server saat menghapus barang.",
      });
    }
  }

  async function handleMovementSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!movementModal || !movItemId) return;
    setSavingMovement(true);
    setFeedback(null);

    const movementType =
      movementModal.mode === "IN"
        ? "IN"
        : movementModal.mode === "ADJUSTMENT"
        ? "ADJUSTMENT"
        : movOutSubtype;

    try {
      const res = await fetch("/api/inventory/movements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: movItemId,
          movementType,
          quantity:
            movementModal.mode !== "ADJUSTMENT" ? Number(movQuantity) : undefined,
          actualStock:
            movementModal.mode === "ADJUSTMENT"
              ? Number(movActualStock)
              : undefined,
          occurredAt: movOccurredAt,
          batchId: movementModal.mode === "OUT" ? movBatchId : undefined,
          batchCode:
            movementModal.mode === "IN" && movBatchCode
              ? movBatchCode
              : undefined,
          supplierName:
            movementModal.mode === "IN" ? movSupplier || null : undefined,
          purchasePriceTotal:
            movementModal.mode === "IN" && movPriceTotal
              ? Number(movPriceTotal)
              : null,
          expiryDate:
            movementModal.mode === "IN" && movExpiryDate ? movExpiryDate : null,
          usagePurpose:
            movementModal.mode === "OUT" ? movPurpose || null : undefined,
          recipientName:
            movementModal.mode === "OUT" ? movRecipient || null : undefined,
          notes: movNotes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          message: json.error || "Gagal mencatat mutasi stok.",
        });
        return;
      }

      setMovementModal(null);
      setFeedback({
        type: "success",
        message:
          movementModal.mode === "IN"
            ? "Barang masuk dari supplier berhasil dicatat ke batch gudang."
            : movementModal.mode === "OUT"
            ? "Pengambilan / pemakaian stok berhasil dicatat ke buku log."
            : "Penyesuaian stock opname berhasil disimpan.",
      });
      await reloadData();
    } catch {
      setFeedback({
        type: "error",
        message: "Terjadi gangguan jaringan saat memproses mutasi stok.",
      });
    } finally {
      setSavingMovement(false);
    }
  }

  function exportMovementsCsv() {
    const headers = [
      "Tanggal & Jam WIB",
      "SKU",
      "Nama Barang",
      "Kategori",
      "Tipe Mutasi",
      "Perubahan Qty",
      "Satuan",
      "Saldo Sebelum",
      "Saldo Sesudah",
      "Supplier / Keperluan",
      "PIC Pengambil",
      "Kode Batch",
      "Harga Beli Total (Rp)",
      "Expired Date",
      "Catatan Detail",
      "Dicatat Oleh",
    ];

    const rows = filteredMovements.map((m) => [
      formatDateTimeId(m.occurredAt),
      m.itemSku,
      m.itemName,
      getCategoryLabel(m.itemCategory),
      getMovementBadge(m.movementType).label,
      m.signedChange > 0 ? `+${m.signedChange}` : String(m.signedChange),
      m.itemUnit,
      String(m.stockBefore),
      String(m.stockAfter),
      m.movementType === "IN" ? m.supplierName || "-" : m.usagePurpose || "-",
      m.recipientName || "-",
      m.batchAllocations.length > 0
        ? m.batchAllocations.map((a) => `${a.batchCode} (${a.qty})`).join("; ")
        : m.batchCode || "-",
      m.purchasePriceTotal !== null ? String(m.purchasePriceTotal) : "-",
      m.expiryDate ? formatDateOnlyWib(m.expiryDate) : "-",
      (m.notes || "-").replace(/\r?\n/g, " "),
      m.actorName,
    ]);

    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csvContent =
      "\uFEFF" +
      [headers.map(escapeCsv).join(","), ...rows.map((r) => r.map(escapeCsv).join(","))].join(
        "\n"
      );

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Log_Gudang_JOZO_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const totalAlerts =
    data.summary.lowStockCount +
    data.summary.expiredCount +
    data.summary.expiringSoonCount;

  return (
    <div className="space-y-6">
      {/* Feedback Alert */}
      {feedback ? (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-3 rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border-2 border-[#183D5D] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold tracking-wider text-slate-500 uppercase">
            <span>Estimasi Nilai Stok & Aset</span>
            <Warehouse className="h-4 w-4 text-[#183D5D]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#183D5D]">
            {formatRupiah(data.summary.estimatedTotalValue)}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Dari <strong>{data.summary.totalItems}</strong> master item &{" "}
            <strong>{formatQty(data.summary.totalAssetUnits)}</strong> unit aset
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold tracking-wider text-slate-500 uppercase">
            <span>Stok Menipis (Reorder)</span>
            <TrendingDown className="h-4 w-4 text-[#C22026]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#C22026]">
            {data.summary.lowStockCount} Item
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Berada pada atau di bawah batas stok minimum
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold tracking-wider text-slate-500 uppercase">
            <span>Pantauan Expired Date</span>
            <CalendarClock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {data.summary.expiredCount + data.summary.expiringSoonCount} Batch/Item
          </div>
          <div className="mt-1 text-xs text-slate-600">
            <span className="font-semibold text-red-600">
              {data.summary.expiredCount} lewat ED
            </span>{" "}
            •{" "}
            <span className="font-semibold text-amber-700">
              {data.summary.expiringSoonCount} mendekati ED (≤30 hr)
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold tracking-wider text-slate-500 uppercase">
            <span>Log Mutasi Bulan Ini</span>
            <History className="h-4 w-4 text-[#183D5D]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#183D5D]">
            {data.summary.movementsThisMonthCount} Aktivitas
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Pemesanan masuk supplier & pengambilan tercatat
          </div>
        </div>
      </div>

      {/* Action Bar & Tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* View Switcher */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("ITEMS")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${
                activeTab === "ITEMS"
                  ? "bg-[#183D5D] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Boxes className="h-4 w-4" />
              Stok, ED & Estimasi Habis ({data.items.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("MOVEMENTS")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${
                activeTab === "MOVEMENTS"
                  ? "bg-[#183D5D] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="h-4 w-4" />
              Buku Log Masuk & Pemakaian ({data.recentMovements.length})
            </button>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#183D5D] px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-[#122e47] transition"
            >
              <Plus className="h-4 w-4" />
              Master Barang / Aset Baru
            </button>
            <button
              type="button"
              onClick={() => openMovementModal("IN")}
              disabled={data.items.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
            >
              <ArrowDownLeft className="h-4 w-4" />
              Barang Masuk (PO Supplier)
            </button>
            <button
              type="button"
              onClick={() => openMovementModal("OUT")}
              disabled={data.items.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C22026] px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-[#a51b20] disabled:opacity-50 transition"
            >
              <ArrowUpRight className="h-4 w-4" />
              Catat Pemakaian / Ambil
            </button>
            <button
              type="button"
              onClick={exportMovementsCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Download className="h-4 w-4" />
              CSV Log
            </button>
            <button
              type="button"
              onClick={reloadData}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-t border-slate-100 pt-3">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === "ITEMS"
                  ? "Cari nama barang, SKU, supplier, atau lokasi simpan..."
                  : "Cari di riwayat log: barang, supplier, PIC, kode batch, catatan..."
              }
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#183D5D] focus:outline-none"
            />
          </div>

          {activeTab === "ITEMS" ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter("ALL")}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  categoryFilter === "ALL"
                    ? "bg-[#183D5D] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Semua Kategori
              </button>
              {INVENTORY_CATEGORIES.map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => setCategoryFilter(cat.value)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    categoryFilter === cat.value
                      ? "bg-[#183D5D] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {cat.shortLabel}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAlertOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  alertOnly
                    ? "border-[#C22026] bg-[#C22026] text-white"
                    : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Perlu Perhatian ({totalAlerts})
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={logItemFilter}
                onChange={(e) => setLogItemFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Semua Barang</option>
                {data.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.sku} — {item.name}
                  </option>
                ))}
              </select>
              <select
                value={logTypeFilter}
                onChange={(e) => setLogTypeFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Semua Jenis Aktivitas</option>
                <option value="IN">Barang Masuk / PO Supplier</option>
                <option value="OUT_USAGE">Pemakaian / Pengambilan</option>
                <option value="OUT_WASTE">Barang Rusak / Expired</option>
                <option value="ADJUSTMENT">Koreksi Stock Opname</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* TAB 1: ITEMS GRID */}
      {activeTab === "ITEMS" ? (
        filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Warehouse className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-base font-bold text-slate-800">
              Belum ada barang yang sesuai filter
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Tambahkan master bahan baku, kemasan, atau peralatan aset untuk mulai melacak stok.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {filteredItems.map((item) => {
              const isAsset = item.category === "PERALATAN_ASET";
              const usedPercent =
                item.totalInboundQty > 0
                  ? Math.min(
                      100,
                      Math.max(
                        0,
                        Math.round(
                          (item.currentStock / item.totalInboundQty) * 100
                        )
                      )
                    )
                  : item.currentStock > 0
                  ? 100
                  : 0;

              const assetBadge = isAsset
                ? getAssetConditionBadge(item.assetCondition)
                : null;

              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#183D5D]/40"
                >
                  <div>
                    {/* Top Row: Badges & Edit/Delete */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                          {item.sku}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-bold ${getCategoryBadgeClass(
                            item.category
                          )}`}
                        >
                          {getCategoryLabel(item.category)}
                        </span>
                        {item.isLowStock ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-xs font-bold text-[#C22026]">
                            <AlertTriangle className="h-3 w-3" />
                            Stok Menipis
                          </span>
                        ) : null}
                        {assetBadge ? (
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-bold ${assetBadge.cls}`}
                          >
                            {assetBadge.label}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          title="Edit Master Barang"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
                          title="Hapus Barang"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Item Title & Storage Location */}
                    <div className="mt-2.5">
                      <h3 className="text-lg font-extrabold text-slate-900">
                        {item.name}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        {item.storageLocation ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-slate-400" />
                            {item.storageLocation}
                          </span>
                        ) : null}
                        <span>
                          Batas Minimum:{" "}
                          <strong className="text-slate-700">
                            {formatQty(item.minStock)} {item.unit}
                          </strong>
                        </span>
                        {item.estimatedStockValue > 0 ? (
                          <span>
                            Nilai Sisa:{" "}
                            <strong className="text-[#183D5D]">
                              {formatRupiah(item.estimatedStockValue)}
                            </strong>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Stock Balance & Consumption Summary */}
                    <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                            Saldo Tersedia Saat Ini
                          </div>
                          <div className="mt-0.5 text-2xl font-extrabold text-[#183D5D]">
                            {formatQty(item.currentStock)}{" "}
                            <span className="text-sm font-bold text-slate-600">
                              {item.unit}
                            </span>
                          </div>
                        </div>
                        <div className="text-right text-xs text-slate-600">
                          <div>
                            Total Masuk:{" "}
                            <strong className="text-slate-900">
                              {formatQty(item.totalInboundQty)} {item.unit}
                            </strong>
                          </div>
                          <div>
                            Total Terpakai:{" "}
                            <strong className="text-[#C22026]">
                              {formatQty(item.totalUsedQty)} {item.unit}
                            </strong>
                          </div>
                        </div>
                      </div>

                      {!isAsset && item.totalInboundQty > 0 ? (
                        <div className="mt-2.5">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full transition-all ${
                                item.isLowStock
                                  ? "bg-[#C22026]"
                                  : "bg-[#183D5D]"
                              }`}
                              style={{ width: `${usedPercent}%` }}
                            />
                          </div>
                          <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                            <span>Sisa {usedPercent}% dari akumulasi stok masuk</span>
                            <span>{item.activeBatches.length} batch aktif</span>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {/* Info Grid: Expiry Date vs Depletion Forecast (or Asset Details) */}
                    {isAsset ? (
                      <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-slate-700">
                        <div className="flex items-center gap-1.5 font-bold text-indigo-950">
                          <Wrench className="h-3.5 w-3.5 text-indigo-700" />
                          Inventori Peralatan & Aset (Non-Expired)
                        </div>
                        <p className="mt-1 text-slate-600">
                          {item.notes ||
                            "Peralatan operasional tetap tanpa masa kadaluarsa. Gunakan menu mutasi untuk mencatat penambahan unit baru atau kerusakan aset."}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {/* Box 1: Expired Date (FEFO) */}
                        <div
                          className={`rounded-xl border p-3 text-xs ${
                            item.expiryStatus === "EXPIRED"
                              ? "border-red-300 bg-red-50"
                              : item.expiryStatus === "CRITICAL" ||
                                item.expiryStatus === "WARNING"
                              ? "border-amber-300 bg-amber-50/70"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="font-bold text-slate-500 uppercase text-[10px] tracking-wider">
                            Expired Date Terdekat (FEFO)
                          </div>
                          {!item.hasExpiry ? (
                            <div className="mt-1 font-semibold text-slate-600">
                              Barang Non-ED
                            </div>
                          ) : item.nearestExpiryDate ? (
                            <>
                              <div className="mt-1 text-sm font-extrabold text-slate-900">
                                {formatDateOnlyWib(item.nearestExpiryDate)}
                              </div>
                              <div
                                className={`mt-0.5 font-semibold ${
                                  item.expiryStatus === "EXPIRED"
                                    ? "text-red-700"
                                    : item.expiryStatus === "CRITICAL" ||
                                      item.expiryStatus === "WARNING"
                                    ? "text-amber-800"
                                    : "text-emerald-700"
                                }`}
                              >
                                {item.daysUntilNearestExpiry !== null &&
                                item.daysUntilNearestExpiry < 0
                                  ? `Lewat ED ${Math.abs(
                                      item.daysUntilNearestExpiry
                                    )} hari lalu (${formatQty(
                                      item.expiredStockQty
                                    )} ${item.unit})`
                                  : `H-${item.daysUntilNearestExpiry} hari lagi`}
                              </div>
                            </>
                          ) : (
                            <div className="mt-1 font-medium text-slate-500">
                              Belum ada batch ber-ED aktif
                            </div>
                          )}
                        </div>

                        {/* Box 2: Estimasi Habis Otomatis */}
                        <div
                          className={`rounded-xl border p-3 text-xs ${
                            item.depletion?.willExpireBeforeEmpty
                              ? "border-red-300 bg-red-50/70"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="font-bold text-slate-500 uppercase text-[10px] tracking-wider">
                            Estimasi Habis Stok
                          </div>
                          {item.currentStock <= 0 ? (
                            <div className="mt-1 text-sm font-extrabold text-[#C22026]">
                              Stok Habis (0 {item.unit})
                            </div>
                          ) : item.depletion &&
                            item.depletion.daysUntilEmpty !== null &&
                            item.depletion.estimatedEmptyDate ? (
                            <>
                              <div className="mt-1 text-sm font-extrabold text-[#183D5D]">
                                ±{item.depletion.daysUntilEmpty} hari lagi (
                                {formatDateOnlyWib(
                                  item.depletion.estimatedEmptyDate
                                )}
                                )
                              </div>
                              <div className="mt-0.5 text-slate-600">
                                Pakai rata-rata{" "}
                                <strong>
                                  {formatQty(item.depletion.avgDailyUsage || 0)}{" "}
                                  {item.unit}/hr
                                </strong>{" "}
                                (~
                                {formatQty(item.depletion.avgMonthlyUsage || 0)}{" "}
                                {item.unit}/bln)
                              </div>
                              {item.depletion.willExpireBeforeEmpty ? (
                                <div className="mt-1 font-bold text-[#C22026]">
                                  ⚠ Risiko melewati tanggal ED sebelum habis!
                                </div>
                              ) : null}
                            </>
                          ) : (
                            <div className="mt-1 text-slate-500">
                              Menunggu log pemakaian pertama untuk hitung laju habis
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card Footer Quick Actions */}
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                    <button
                      type="button"
                      onClick={() => openMovementModal("IN", item.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition"
                    >
                      <PackagePlus className="h-3.5 w-3.5" />
                      + Stok Masuk
                    </button>
                    <button
                      type="button"
                      onClick={() => openMovementModal("OUT", item.id)}
                      disabled={item.currentStock <= 0}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#C22026]/10 px-2.5 py-1.5 text-xs font-bold text-[#C22026] hover:bg-[#C22026]/20 disabled:opacity-40 transition"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      - Catat Pakai
                    </button>
                    <button
                      type="button"
                      onClick={() => openMovementModal("ADJUSTMENT", item.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Opname
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailItemId(item.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#183D5D]/25 bg-white px-2.5 py-1.5 text-xs font-bold text-[#183D5D] hover:bg-[#183D5D]/5 transition"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Batch & Kartu Stok
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* TAB 2: MOVEMENT LEDGER TABLE */
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {filteredMovements.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada catatan riwayat mutasi yang cocok dengan filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3.5">Tanggal & Jam (WIB)</th>
                    <th className="px-4 py-3.5">Barang</th>
                    <th className="px-4 py-3.5">Aktivitas</th>
                    <th className="px-4 py-3.5">Jumlah & Alur Saldo</th>
                    <th className="px-4 py-3.5">Detail Supplier / Pemakaian & Batch</th>
                    <th className="px-4 py-3.5">Dicatat Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredMovements.map((mov) => {
                    const badge = getMovementBadge(mov.movementType);
                    const isPositive = mov.signedChange >= 0;
                    return (
                      <tr key={mov.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs font-semibold text-slate-700">
                          {formatDateTimeId(mov.occurredAt)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-slate-900">
                            {mov.itemName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {mov.itemSku} • {getCategoryLabel(mov.itemCategory)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div
                            className={`text-sm font-extrabold ${
                              isPositive ? "text-emerald-700" : "text-[#C22026]"
                            }`}
                          >
                            {isPositive ? "+" : ""}
                            {formatQty(mov.signedChange)} {mov.itemUnit}
                          </div>
                          <div className="text-xs text-slate-500">
                            Saldo: {formatQty(mov.stockBefore)} →{" "}
                            <strong className="text-slate-800">
                              {formatQty(mov.stockAfter)} {mov.itemUnit}
                            </strong>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700 max-w-md">
                          {mov.movementType === "IN" ? (
                            <div className="space-y-0.5">
                              <div>
                                Supplier:{" "}
                                <strong>{mov.supplierName || "-"}</strong>
                                {mov.batchCode ? (
                                  <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px]">
                                    {mov.batchCode}
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-slate-500">
                                {mov.purchasePriceTotal !== null
                                  ? `Nilai Beli: ${formatRupiah(
                                      mov.purchasePriceTotal
                                    )}`
                                  : "Harga beli tidak diisi"}
                                {mov.expiryDate
                                  ? ` • ED: ${formatDateOnlyWib(mov.expiryDate)}`
                                  : ""}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <div>
                                Keperluan:{" "}
                                <strong>{mov.usagePurpose || "-"}</strong>
                                {mov.recipientName
                                  ? ` • PIC Ambil: ${mov.recipientName}`
                                  : ""}
                              </div>
                              {mov.batchAllocations.length > 0 ? (
                                <div className="text-slate-500">
                                  Potong Batch:{" "}
                                  {mov.batchAllocations
                                    .map(
                                      (b) =>
                                        `${b.batchCode} (${formatQty(b.qty)} ${
                                          mov.itemUnit
                                        })`
                                    )
                                    .join(", ")}
                                </div>
                              ) : null}
                            </div>
                          )}
                          {mov.notes ? (
                            <div className="mt-1 italic text-slate-600">
                              “{mov.notes}”
                            </div>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-600">
                          {mov.actorName}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: CREATE NEW MASTER ITEM (+ INITIAL STOCK) */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#183D5D]">
                  Tambah Master Barang / Aset Gudang
                </h3>
                <p className="text-xs text-slate-500">
                  Daftarkan bahan baku, kemasan, atau peralatan aset beserta stok awal dari supplier.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Kategori Jenis Barang *
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewCategory(val);
                      if (val === "BAHAN_BAKU") {
                        setNewHasExpiry(true);
                        setNewUnit("kg");
                      } else if (val === "PERALATAN_ASET") {
                        setNewHasExpiry(false);
                        setNewUnit("unit");
                      } else if (val === "KEMASAN") {
                        setNewHasExpiry(false);
                        setNewUnit("pcs");
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Kode SKU (Kosongkan untuk Otomatis)
                  </label>
                  <input
                    type="text"
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    placeholder="Otomatis mis. INV-BB-003"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Nama Barang / Peralatan *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Contoh: Biji Kopi Arabika Gayo / Susu UHT / Grinder"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Satuan Hitung *
                  </label>
                  <select
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Batas Peringatan Stok Minimum ({newUnit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={newMinStock}
                    onChange={(e) => setNewMinStock(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Lokasi Penyimpanan
                  </label>
                  <input
                    type="text"
                    value={newStorageLocation}
                    onChange={(e) => setNewStorageLocation(e.target.value)}
                    placeholder="Mis. Gudang Utama / Roastery / Rak A"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {newCategory === "PERALATAN_ASET" ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Status Kondisi Peralatan / Aset
                  </label>
                  <select
                    value={newAssetCondition}
                    onChange={(e) => setNewAssetCondition(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {ASSET_CONDITIONS.map((cond) => (
                      <option key={cond.value} value={cond.value}>
                        {cond.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-center">
                  <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newHasExpiry}
                      onChange={(e) => setNewHasExpiry(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#183D5D]"
                    />
                    Barang ini memiliki Expired Date (ED)
                  </label>
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      Target/Estimasi Pakai Harian (Opsional, {newUnit}/hari)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newEstDaily}
                      onChange={(e) => setNewEstDaily(e.target.value)}
                      placeholder="Otomatis dari log jika dikosongkan"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Catatan Barang / Spesifikasi (Opsional)
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Keterangan tambahan barang atau penempatan unit"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {/* Optional Initial Inbound Section */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                <label className="flex items-center gap-2 text-sm font-bold text-emerald-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={withInitialStock}
                    onChange={(e) => setWithInitialStock(e.target.checked)}
                    className="h-4 w-4 rounded border-emerald-400 text-emerald-700"
                  />
                  Sekalian catat stok masuk awal / pemesanan pertama dari supplier
                </label>

                {withInitialStock ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Qty Masuk Awal ({newUnit}) *
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        required={withInitialStock}
                        value={initQty}
                        onChange={(e) => setInitQty(e.target.value)}
                        placeholder={`Contoh: 1000 (${newUnit})`}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Tanggal & Jam Masuk (WIB)
                      </label>
                      <input
                        type="datetime-local"
                        value={initReceivedAt}
                        onChange={(e) => setInitReceivedAt(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Nama Supplier (Opsional)
                      </label>
                      <input
                        type="text"
                        value={initSupplier}
                        onChange={(e) => setInitSupplier(e.target.value)}
                        placeholder="Mis. PT Kopi Nusantara"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Total Harga Beli Batch (Rp, Opsional)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={initPriceTotal}
                        onChange={(e) => setInitPriceTotal(e.target.value)}
                        placeholder="Mis. 135000000"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    {newCategory !== "PERALATAN_ASET" && newHasExpiry ? (
                      <div>
                        <label className="block text-xs font-bold text-slate-700">
                          Expired Date (ED Batch Ini)
                        </label>
                        <input
                          type="date"
                          value={initExpiryDate}
                          onChange={(e) => setInitExpiryDate(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    ) : null}

                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        No. PO / Kode Batch (Opsional)
                      </label>
                      <input
                        type="text"
                        value={initBatchCode}
                        onChange={(e) => setInitBatchCode(e.target.value)}
                        placeholder="Otomatis jika dikosongkan"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingCreate}
                  className="rounded-xl bg-[#183D5D] px-5 py-2 text-sm font-bold text-white hover:bg-[#122e47] disabled:opacity-50"
                >
                  {savingCreate ? "Menyimpan..." : "Simpan ke Gudang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* MODAL 2: EDIT ITEM MASTER */}
      {editItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#183D5D]">
                  Edit Master Barang ({editItem.sku})
                </h3>
                <p className="text-xs text-slate-500">
                  Perbarui informasi kategori, batas minimum, lokasi, atau kondisi aset.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Kategori
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Satuan
                  </label>
                  <select
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Nama Barang / Aset *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Stok Minimum ({editUnit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={editMinStock}
                    onChange={(e) => setEditMinStock(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Lokasi Penyimpanan
                  </label>
                  <input
                    type="text"
                    value={editStorageLocation}
                    onChange={(e) => setEditStorageLocation(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {editCategory === "PERALATAN_ASET" ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Kondisi Aset
                  </label>
                  <select
                    value={editAssetCondition}
                    onChange={(e) => setEditAssetCondition(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {ASSET_CONDITIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-center">
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editHasExpiry}
                      onChange={(e) => setEditHasExpiry(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Memiliki Expired Date (ED)
                  </label>
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      Target Pakai Harian ({editUnit}/hr)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={editEstDaily}
                      onChange={(e) => setEditEstDaily(e.target.value)}
                      placeholder="Opsional"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Catatan
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-[#183D5D] px-5 py-2 text-sm font-bold text-white hover:bg-[#122e47] disabled:opacity-50"
                >
                  {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* MODAL 3: RECORD MOVEMENT (INBOUND PO / USAGE OUTBOUND / OPNAME) */}
      {movementModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#183D5D]">
                  {movementModal.mode === "IN"
                    ? "Catat Barang Masuk / PO Supplier"
                    : movementModal.mode === "OUT"
                    ? "Catat Pengambilan / Pemakaian Stok"
                    : "Koreksi Stock Opname Fisik"}
                </h3>
                <p className="text-xs text-slate-500">
                  {movementModal.mode === "IN"
                    ? "Menambah saldo barang dan membuat batch baru beserta Expired Date."
                    : movementModal.mode === "OUT"
                    ? "Mencatat tanggal, jam, jumlah keluar, keperluan, dan memotong batch otomatis (FEFO)."
                    : "Menyesuaikan saldo sistem agar sama dengan hasil hitung fisik di gudang."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovementModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleMovementSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Pilih Barang / Peralatan *
                </label>
                <select
                  value={movItemId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setMovItemId(nextId);
                    setMovBatchId("AUTO_FEFO");
                    const found = data.items.find((i) => i.id === nextId);
                    if (found) {
                      setMovActualStock(String(found.currentStock));
                    }
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                >
                  {data.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sku} — {item.name} (Sisa:{" "}
                      {formatQty(item.currentStock)} {item.unit})
                    </option>
                  ))}
                </select>
              </div>

              {selectedMovItem ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Saldo Saat Ini:{" "}
                    <strong className="text-[#183D5D] text-sm">
                      {formatQty(selectedMovItem.currentStock)}{" "}
                      {selectedMovItem.unit}
                    </strong>
                  </span>
                  <span>
                    Batch Aktif:{" "}
                    <strong>{selectedMovItem.activeBatches.length}</strong>
                  </span>
                </div>
              ) : null}

              {movementModal.mode === "OUT" ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMovOutSubtype("OUT_USAGE");
                      setMovPurpose("Produksi Kopi Roastery & Kitchen");
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      movOutSubtype === "OUT_USAGE"
                        ? "border-[#C22026] bg-[#C22026] text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    Pemakaian Operasional / Produksi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMovOutSubtype("OUT_WASTE");
                      setMovPurpose("Barang Rusak / Tumpah / Expired");
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      movOutSubtype === "OUT_WASTE"
                        ? "border-amber-600 bg-amber-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    Barang Rusak / Tumpah / Expired
                  </button>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {movementModal.mode === "ADJUSTMENT" ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      Hasil Hitung Fisik Aktual ({selectedMovItem?.unit || "unit"}) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={movActualStock}
                      onChange={(e) => setMovActualStock(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      {movementModal.mode === "IN"
                        ? `Jumlah Masuk (${selectedMovItem?.unit || "unit"}) *`
                        : `Jumlah Diambil / Keluar (${
                            selectedMovItem?.unit || "unit"
                          }) *`}
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.001"
                      required
                      value={movQuantity}
                      onChange={(e) => setMovQuantity(e.target.value)}
                      placeholder={
                        movementModal.mode === "IN"
                          ? "Contoh: 1000"
                          : "Contoh: 300"
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Tanggal & Jam Kejadian (WIB) *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={movOccurredAt}
                    onChange={(e) => setMovOccurredAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {movementModal.mode === "IN" ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      Nama Supplier
                    </label>
                    <input
                      type="text"
                      value={movSupplier}
                      onChange={(e) => setMovSupplier(e.target.value)}
                      placeholder="Mis. PT Kopi Nusantara"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      Total Harga Beli Batch (Rp, Opsional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={movPriceTotal}
                      onChange={(e) => setMovPriceTotal(e.target.value)}
                      placeholder="Mis. 135000000"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  {selectedMovItem &&
                  selectedMovItem.category !== "PERALATAN_ASET" &&
                  selectedMovItem.hasExpiry ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Expired Date (ED Batch Ini)
                      </label>
                      <input
                        type="date"
                        value={movExpiryDate}
                        onChange={(e) => setMovExpiryDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  ) : null}
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      Kode Batch / No. Nota PO (Opsional)
                    </label>
                    <input
                      type="text"
                      value={movBatchCode}
                      onChange={(e) => setMovBatchCode(e.target.value)}
                      placeholder="Otomatis jika dikosongkan"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ) : null}

              {movementModal.mode === "OUT" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Keperluan Pengambilan *
                      </label>
                      <input
                        type="text"
                        required
                        value={movPurpose}
                        onChange={(e) => setMovPurpose(e.target.value)}
                        placeholder="Mis. Produksi Kopi Bulan ke-1"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Diambil / Diterima Oleh (PIC)
                      </label>
                      <input
                        type="text"
                        value={movRecipient}
                        onChange={(e) => setMovRecipient(e.target.value)}
                        placeholder="Mis. Bagus Pratama (Kitchen)"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  {selectedMovItem && selectedMovItem.activeBatches.length > 0 ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Sumber Batch yang Dipotong
                      </label>
                      <select
                        value={movBatchId}
                        onChange={(e) => setMovBatchId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="AUTO_FEFO">
                          Otomatis FEFO (Prioritaskan ED paling dekat lebih dulu)
                        </option>
                        {selectedMovItem.activeBatches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.batchCode} — Sisa {formatQty(b.remainingQty)}{" "}
                            {selectedMovItem.unit}
                            {b.expiryDate
                              ? ` (ED: ${formatDateOnlyWib(b.expiryDate)})`
                              : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Catatan / Rincian Aktivitas{" "}
                  {movementModal.mode === "ADJUSTMENT" ? "*" : "(Opsional)"}
                </label>
                <textarea
                  rows={2}
                  required={movementModal.mode === "ADJUSTMENT"}
                  value={movNotes}
                  onChange={(e) => setMovNotes(e.target.value)}
                  placeholder={
                    movementModal.mode === "IN"
                      ? "Keterangan penerimaan barang / kondisi segel supplier..."
                      : movementModal.mode === "OUT"
                      ? "Detail penggunaan, mis. pengambilan 300 kg kopi untuk roasting & seduhan..."
                      : "Alasan selisih fisik stock opname..."
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setMovementModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingMovement}
                  className={`rounded-xl px-5 py-2 text-sm font-bold text-white disabled:opacity-50 ${
                    movementModal.mode === "IN"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : movementModal.mode === "OUT"
                      ? "bg-[#C22026] hover:bg-[#a51b20]"
                      : "bg-[#183D5D] hover:bg-[#122e47]"
                  }`}
                >
                  {savingMovement ? "Memproses..." : "Simpan Transaksi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* MODAL 4: ITEM BATCHES & KARTU STOK DETAIL */}
      {detailItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                    {detailItem.sku}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-xs font-bold ${getCategoryBadgeClass(
                      detailItem.category
                    )}`}
                  >
                    {getCategoryLabel(detailItem.category)}
                  </span>
                </div>
                <h3 className="mt-1.5 text-xl font-extrabold text-[#183D5D]">
                  {detailItem.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Saldo saat ini:{" "}
                  <strong className="text-slate-800">
                    {formatQty(detailItem.currentStock)} {detailItem.unit}
                  </strong>{" "}
                  • Total masuk:{" "}
                  {formatQty(detailItem.totalInboundQty)} {detailItem.unit} •
                  Total terpakai:{" "}
                  <strong className="text-[#C22026]">
                    {formatQty(detailItem.totalUsedQty)} {detailItem.unit}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailItemId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Active Batches Section */}
            <div>
              <h4 className="text-sm font-extrabold text-slate-800">
                Daftar Batch Kedatangan Aktif (Urutan Prioritas FEFO)
              </h4>
              {detailItem.activeBatches.length === 0 ? (
                <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                  Tidak ada batch aktif tersisa untuk barang ini.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-bold text-slate-600 uppercase">
                      <tr>
                        <th className="px-3 py-2.5">Kode Batch</th>
                        <th className="px-3 py-2.5">Tanggal Masuk</th>
                        <th className="px-3 py-2.5">Supplier</th>
                        <th className="px-3 py-2.5">Qty Awal → Sisa</th>
                        <th className="px-3 py-2.5">Harga Beli</th>
                        <th className="px-3 py-2.5">Expired Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {detailItem.activeBatches.map((b) => (
                        <tr key={b.id}>
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-800">
                            {b.batchCode}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {formatDateTimeId(b.receivedAt)}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-800">
                            {b.supplierName || "-"}
                          </td>
                          <td className="px-3 py-2.5">
                            {formatQty(b.initialQty)} →{" "}
                            <strong className="text-[#183D5D]">
                              {formatQty(b.remainingQty)} {detailItem.unit}
                            </strong>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {b.purchasePriceTotal !== null
                              ? formatRupiah(b.purchasePriceTotal)
                              : "-"}
                          </td>
                          <td className="px-3 py-2.5">
                            {b.expiryDate ? (
                              <span
                                className={`font-bold ${
                                  b.daysUntilExpiry !== null &&
                                  b.daysUntilExpiry < 0
                                    ? "text-red-600"
                                    : b.daysUntilExpiry !== null &&
                                      b.daysUntilExpiry <= 30
                                    ? "text-amber-700"
                                    : "text-emerald-700"
                                }`}
                              >
                                {formatDateOnlyWib(b.expiryDate)} (
                                {b.daysUntilExpiry !== null &&
                                b.daysUntilExpiry < 0
                                  ? `Lewat ${Math.abs(b.daysUntilExpiry)} hr`
                                  : `H-${b.daysUntilExpiry}`}
                                )
                              </span>
                            ) : (
                              <span className="text-slate-400">Non-ED</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Item Movement Ledger */}
            <div>
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-slate-800">
                  Kartu Stok & Alur Penggunaan ({detailMovements.length} aktivitas terakhir)
                </h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const id = detailItem.id;
                      setDetailItemId(null);
                      openMovementModal("IN", id);
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    + Barang Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = detailItem.id;
                      setDetailItemId(null);
                      openMovementModal("OUT", id);
                    }}
                    disabled={detailItem.currentStock <= 0}
                    className="rounded-lg bg-[#C22026] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#a51b20] disabled:opacity-40"
                  >
                    - Catat Pemakaian
                  </button>
                </div>
              </div>

              {detailMovements.length === 0 ? (
                <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                  Belum ada catatan mutasi untuk barang ini.
                </p>
              ) : (
                <div className="mt-2 space-y-2">
                  {detailMovements.map((m) => {
                    const badge = getMovementBadge(m.movementType);
                    const isPos = m.signedChange >= 0;
                    return (
                      <div
                        key={m.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="font-bold text-slate-800">
                              {formatDateTimeId(m.occurredAt)} WIB
                            </span>
                            <span className="text-slate-500">
                              • Oleh: {m.actorName}
                            </span>
                          </div>
                          <div className="text-slate-700">
                            {m.movementType === "IN" ? (
                              <>
                                Supplier:{" "}
                                <strong>{m.supplierName || "-"}</strong>
                                {m.purchasePriceTotal !== null
                                  ? ` (${formatRupiah(m.purchasePriceTotal)})`
                                  : ""}
                              </>
                            ) : (
                              <>
                                Keperluan:{" "}
                                <strong>{m.usagePurpose || "-"}</strong>
                                {m.recipientName
                                  ? ` • Diambil: ${m.recipientName}`
                                  : ""}
                              </>
                            )}
                          </div>
                          {m.notes ? (
                            <div className="italic text-slate-600">
                              “{m.notes}”
                            </div>
                          ) : null}
                        </div>

                        <div className="sm:text-right whitespace-nowrap">
                          <div
                            className={`text-sm font-extrabold ${
                              isPos ? "text-emerald-700" : "text-[#C22026]"
                            }`}
                          >
                            {isPos ? "+" : ""}
                            {formatQty(m.signedChange)} {m.itemUnit}
                          </div>
                          <div className="text-slate-500">
                            {formatQty(m.stockBefore)} →{" "}
                            <strong className="text-slate-900">
                              {formatQty(m.stockAfter)} {m.itemUnit}
                            </strong>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
