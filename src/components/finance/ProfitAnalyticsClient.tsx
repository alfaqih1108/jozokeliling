"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Calculator,
  Calendar,
  CheckCircle2,
  Coffee,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { formatDateTimeId, formatRupiah } from "@/lib/format";
import {
  calcMarginPercent,
  type ProductHppCatalogDto,
  type ProfitAnalyticsDashboardData,
  type ProfitPeriodMode,
} from "@/lib/profit-shared";

interface EditableCostRow {
  localId: string;
  itemName: string;
  specNote: string;
  costAmount: string;
}

function makeRowId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ProfitAnalyticsClient({
  initialData,
}: {
  initialData: ProfitAnalyticsDashboardData;
}) {
  const [data, setData] = useState<ProfitAnalyticsDashboardData>(initialData);
  const [activeTab, setActiveTab] = useState<"ANALYTICS" | "HPP_RECIPES">(
    "ANALYTICS"
  );
  const [loading, setLoading] = useState(false);

  // Period controls
  const [mode, setMode] = useState<ProfitPeriodMode>(initialData.period.mode);
  const [monthKey, setMonthKey] = useState<string>(initialData.period.monthKey);
  const [customFrom, setCustomFrom] = useState<string>(
    initialData.period.fromDate
  );
  const [customTo, setCustomTo] = useState<string>(initialData.period.toDate);

  // Recipe search & filter
  const [recipeSearch, setRecipeSearch] = useState("");
  const [recipeCategory, setRecipeCategory] = useState("ALL");

  // Feedback message
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // HPP Recipe Editor Modal
  const [editProduct, setEditProduct] = useState<ProductHppCatalogDto | null>(
    null
  );
  const [costRows, setCostRows] = useState<EditableCostRow[]>([]);
  const [recalculatePastOrders, setRecalculatePastOrders] = useState(false);
  const [savingHpp, setSavingHpp] = useState(false);

  async function fetchAnalytics(override?: {
    mode?: ProfitPeriodMode;
    month?: string;
    from?: string;
    to?: string;
  }) {
    const nextMode = override?.mode ?? mode;
    const nextMonth = override?.month ?? monthKey;
    const nextFrom = override?.from ?? customFrom;
    const nextTo = override?.to ?? customTo;

    setLoading(true);
    try {
      const qs = new URLSearchParams({ mode: nextMode });
      if (nextMode === "month") qs.set("month", nextMonth);
      if (nextMode === "custom") {
        qs.set("from", nextFrom);
        qs.set("to", nextTo);
      }
      const res = await fetch(`/api/profit/analytics?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json: ProfitAnalyticsDashboardData = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleSelectMode(nextMode: ProfitPeriodMode) {
    setMode(nextMode);
    if (nextMode !== "custom") {
      void fetchAnalytics({ mode: nextMode });
    }
  }

  function handleMonthChange(nextMonth: string) {
    setMonthKey(nextMonth);
    setMode("month");
    void fetchAnalytics({ mode: "month", month: nextMonth });
  }

  function handleApplyCustomRange(e: React.FormEvent) {
    e.preventDefault();
    setMode("custom");
    void fetchAnalytics({ mode: "custom", from: customFrom, to: customTo });
  }

  function openHppEditor(product: ProductHppCatalogDto) {
    setEditProduct(product);
    setRecalculatePastOrders(false);
    if (product.costItems.length > 0) {
      setCostRows(
        product.costItems.map((ci) => ({
          localId: ci.id || makeRowId(),
          itemName: ci.itemName,
          specNote: ci.specNote || "",
          costAmount: String(ci.costAmount),
        }))
      );
    } else {
      setCostRows([
        {
          localId: makeRowId(),
          itemName: "Bahan Utama / Kopi",
          specNote: "",
          costAmount: product.totalHpp > 0 ? String(product.totalHpp) : "",
        },
        {
          localId: makeRowId(),
          itemName: "Cup + Lid + Sedotan",
          specNote: "1 set",
          costAmount: "950",
        },
      ]);
    }
  }

  function addEmptyCostRow(preset?: {
    itemName: string;
    specNote: string;
    costAmount: string;
  }) {
    setCostRows((prev) => [
      ...prev,
      {
        localId: makeRowId(),
        itemName: preset?.itemName ?? "",
        specNote: preset?.specNote ?? "",
        costAmount: preset?.costAmount ?? "",
      },
    ]);
  }

  function updateCostRow(
    localId: string,
    field: "itemName" | "specNote" | "costAmount",
    value: string
  ) {
    setCostRows((prev) =>
      prev.map((r) => (r.localId === localId ? { ...r, [field]: value } : r))
    );
  }

  function removeCostRow(localId: string) {
    setCostRows((prev) => prev.filter((r) => r.localId !== localId));
  }

  const liveEditorTotalHpp = useMemo(() => {
    return costRows.reduce((sum, r) => {
      const n = Number(r.costAmount);
      return sum + (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
    }, 0);
  }, [costRows]);

  async function handleSaveHpp(e: React.FormEvent) {
    e.preventDefault();
    if (!editProduct) return;

    setSavingHpp(true);
    setFeedback(null);

    try {
      const payloadItems = costRows
        .filter((r) => r.itemName.trim().length > 0 || Number(r.costAmount) > 0)
        .map((r) => ({
          itemName: r.itemName.trim(),
          specNote: r.specNote.trim() || null,
          costAmount: Math.max(0, Math.round(Number(r.costAmount) || 0)),
        }));

      const res = await fetch(`/api/profit/hpp/${editProduct.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: payloadItems,
          recalculatePastOrders,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          message: json.error || "Gagal menyimpan rincian HPP produk.",
        });
        return;
      }

      const savedName = editProduct.name;
      setEditProduct(null);
      setFeedback({
        type: "success",
        message: `Rincian HPP "${savedName}" berhasil disimpan (Total HPP: ${formatRupiah(
          json.totalHpp
        )} / porsi).`,
      });
      await fetchAnalytics();
    } catch {
      setFeedback({
        type: "error",
        message: "Terjadi gangguan jaringan saat menyimpan HPP produk.",
      });
    } finally {
      setSavingHpp(false);
    }
  }

  function exportProfitCsv() {
    const headers = [
      "Bagian",
      "Nama / Tanggal",
      "Kategori / Gerobak",
      "Qty Terjual",
      "Omzet (Rp)",
      "Total HPP (Rp)",
      "Gross Profit (Rp)",
      "Margin (%)",
    ];

    const rows: string[][] = [
      [
        "RINGKASAN PERIODE",
        data.period.label,
        `${data.period.fromDate} s/d ${data.period.toDate}`,
        String(data.kpis.totalItemsSold),
        String(data.kpis.totalRevenue),
        String(data.kpis.totalHpp),
        String(data.kpis.grossProfit),
        String(data.kpis.marginPercent),
      ],
      ...data.dailyTrend.map((d) => [
        "TREN HARIAN",
        d.dateKey,
        `${d.orders} transaksi`,
        String(d.qty),
        String(d.revenue),
        String(d.hpp),
        String(d.profit),
        String(d.marginPct),
      ]),
      ...data.productBreakdown.map((p) => [
        "PER PRODUK",
        p.productName,
        p.category,
        String(p.qtySold),
        String(p.revenue),
        String(p.totalHpp),
        String(p.grossProfit),
        String(p.marginPct),
      ]),
      ...data.driverBreakdown.map((drv) => [
        "PER DRIVER",
        `${drv.fullName} (${drv.driverCode})`,
        drv.cartCode,
        String(drv.qtySold),
        String(drv.revenue),
        String(drv.totalHpp),
        String(drv.grossProfit),
        String(drv.marginPct),
      ]),
    ];

    const esc = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csv =
      "\uFEFF" +
      [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join(
        "\n"
      );

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan_Profit_JOZO_${data.period.fromDate}_${data.period.toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const productCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of data.productsCatalog) set.add(p.category);
    return Array.from(set);
  }, [data.productsCatalog]);

  const filteredCatalog = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return data.productsCatalog.filter((p) => {
      if (recipeCategory !== "ALL" && p.category !== recipeCategory) {
        return false;
      }
      if (!q) return true;
      const compMatch = p.costItems.some((c) =>
        c.itemName.toLowerCase().includes(q)
      );
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        compMatch
      );
    });
  }, [data.productsCatalog, recipeCategory, recipeSearch]);

  const hppPctOfRevenue =
    data.kpis.totalRevenue > 0
      ? Math.round((data.kpis.totalHpp / data.kpis.totalRevenue) * 1000) / 10
      : 0;

  return (
    <div className="space-y-6">
      {/* Feedback Banner */}
      {feedback ? (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-semibold ${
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

      {/* Main Navigation Tabs + Period Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab("ANALYTICS")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-extrabold transition ${
                activeTab === "ANALYTICS"
                  ? "bg-[#183D5D] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <TrendingUp className="h-4 w-4" />
              Analisa Profit & Periode
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("HPP_RECIPES")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-extrabold transition ${
                activeTab === "HPP_RECIPES"
                  ? "bg-[#183D5D] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Calculator className="h-4 w-4" />
              Input Rincian HPP Produk ({data.kpis.configuredProductsCount}/
              {data.kpis.totalProductsCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportProfitCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
            >
              <Download className="h-4 w-4" />
              Ekspor CSV Profit
            </button>
            <button
              type="button"
              onClick={() => void fetchAnalytics()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#183D5D] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#122e47] disabled:opacity-50 transition"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Muat Ulang
            </button>
          </div>
        </div>

        {/* Period Filter Row */}
        <div className="border-t border-slate-100 pt-3 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "today", label: "Hari Ini" },
                { key: "7d", label: "1 Minggu" },
                { key: "month", label: "Per Bulan" },
                { key: "30d", label: "30 Hari Terakhir" },
                { key: "custom", label: "Custom Tanggal" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSelectMode(opt.key)}
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  mode === opt.key
                    ? "bg-[#C22026] text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Dynamic Month or Custom Date Inputs */}
          <div className="flex flex-wrap items-center gap-2">
            {mode === "month" ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5">
                <Calendar className="h-4 w-4 text-[#183D5D]" />
                <span className="text-xs font-bold text-slate-600">
                  Pilih Bulan:
                </span>
                <input
                  type="month"
                  value={monthKey}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800"
                />
              </div>
            ) : null}

            {mode === "custom" ? (
              <form
                onSubmit={handleApplyCustomRange}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5"
              >
                <span className="text-xs font-bold text-slate-600">Dari:</span>
                <input
                  type="date"
                  required
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800"
                />
                <span className="text-xs font-bold text-slate-600">
                  Sampai:
                </span>
                <input
                  type="date"
                  required
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-[#183D5D] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#122e47]"
                >
                  Terapkan
                </button>
              </form>
            ) : null}

            <span className="text-xs font-semibold text-slate-500">
              Periode aktif:{" "}
              <strong className="text-[#183D5D]">{data.period.label}</strong> (
              {data.period.fromDate} s/d {data.period.toDate})
            </span>
          </div>
        </div>
      </div>

      {/* KPI Summary Cards (Always visible across both tabs for quick context) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border-2 border-emerald-700 bg-white p-5 shadow-[4px_4px_0px_0px_#047857]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Gross Profit (Omzet − HPP)
            </span>
            <TrendingUp className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-800">
            {formatRupiah(data.kpis.grossProfit)}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
            <span>
              Margin Kotor:{" "}
              <strong className="text-emerald-700">
                {data.kpis.marginPercent}%
              </strong>
            </span>
            <span>
              Avg:{" "}
              <strong>{formatRupiah(data.kpis.avgProfitPerItem)}/item</strong>
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Total Omzet Penjualan
            </span>
            <Wallet className="h-5 w-5 text-[#183D5D]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#183D5D]">
            {formatRupiah(data.kpis.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            <strong>{data.kpis.totalItemsSold}</strong> item dari{" "}
            <strong>{data.kpis.totalOrders}</strong> transaksi lunas
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Total Modal HPP Produk
            </span>
            <Calculator className="h-5 w-5 text-[#C22026]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#C22026]">
            {formatRupiah(data.kpis.totalHpp)}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Porsi biaya bahan & kemasan:{" "}
            <strong className="text-slate-800">{hppPctOfRevenue}%</strong> dari
            omzet
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              Kelengkapan Resep HPP
            </span>
            <Coffee className="h-5 w-5 text-[#183D5D]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#183D5D]">
            {data.kpis.configuredProductsCount} / {data.kpis.totalProductsCount}{" "}
            Menu
          </div>
          <div className="mt-1">
            <button
              type="button"
              onClick={() =>
                setActiveTab(
                  activeTab === "HPP_RECIPES" ? "ANALYTICS" : "HPP_RECIPES"
                )
              }
              className="text-xs font-extrabold text-[#C22026] hover:underline"
            >
              {activeTab === "HPP_RECIPES"
                ? "← Kembali ke Grafik & Tabel Profit"
                : "Kelola Rincian Item HPP per Produk →"}
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: ANALYTICS, CHARTS & BREAKDOWNS */}
      {activeTab === "ANALYTICS" ? (
        <div className="space-y-6">
          {/* Daily Trend Chart: HPP vs Gross Profit (= Omzet) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#183D5D]">
                  Tren Harian: Modal HPP vs Gross Profit ({data.period.label})
                </h2>
                <p className="text-xs text-slate-500">
                  Tumpukan batang merepresentasikan Total Omzet Harian (Modal HPP + Gross Profit).
                </p>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.dailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: "#183D5D" }}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: "#64748B" }}
                    tickFormatter={(v) =>
                      v >= 1000000
                        ? `${(v / 1000000).toFixed(1)}jt`
                        : v >= 1000
                        ? `${Math.round(v / 1000)}k`
                        : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatRupiah(Number(value) || 0),
                      String(name),
                    ]}
                  />
                  <Legend />
                  <Bar
                    dataKey="hpp"
                    name="Modal HPP"
                    stackId="rev"
                    fill="#C22026"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="profit"
                    name="Gross Profit"
                    stackId="rev"
                    fill="#047857"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Product Profit Breakdown Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 p-5">
              <div>
                <h3 className="text-base font-extrabold text-[#183D5D]">
                  Kontribusi Profit per Menu / Produk
                </h3>
                <p className="text-xs text-slate-500">
                  Perbandingan kuantitas terjual, omzet, beban HPP, serta profit kotor masing-masing menu pada periode terpilih.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("HPP_RECIPES")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#183D5D]/30 px-3 py-1.5 text-xs font-bold text-[#183D5D] hover:bg-[#183D5D]/5 w-fit"
              >
                <Pencil className="h-3.5 w-3.5" />
                Ubah Komponen HPP
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Menu Produk</th>
                    <th className="px-4 py-3 text-right">Harga Jual</th>
                    <th className="px-4 py-3 text-right">HPP / Unit</th>
                    <th className="px-4 py-3 text-right">Terjual</th>
                    <th className="px-4 py-3 text-right">Total Omzet</th>
                    <th className="px-4 py-3 text-right">Total HPP</th>
                    <th className="px-4 py-3 text-right">Gross Profit</th>
                    <th className="px-4 py-3 text-right">Margin</th>
                    <th className="px-4 py-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {data.productBreakdown.map((row) => {
                    const catalogMatch = data.productsCatalog.find(
                      (c) => c.id === row.productId
                    );
                    return (
                      <tr key={row.productId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {row.productName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.category}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-700">
                          {formatRupiah(row.unitPrice)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#C22026]">
                          {formatRupiah(row.currentUnitHpp)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-slate-900">
                          {row.qtySold}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-[#183D5D]">
                          {formatRupiah(row.revenue)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#C22026]">
                          {formatRupiah(row.totalHpp)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-extrabold text-emerald-700">
                          {formatRupiah(row.grossProfit)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                            {row.qtySold > 0
                              ? `${row.marginPct}%`
                              : `${calcMarginPercent(
                                  row.unitPrice - row.currentUnitHpp,
                                  row.unitPrice
                                )}%`}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center">
                          {catalogMatch ? (
                            <button
                              type="button"
                              onClick={() => openHppEditor(catalogMatch)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-[#183D5D] hover:bg-slate-100"
                            >
                              Rincian HPP
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Driver / Cart Profit Breakdown Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-5">
              <h3 className="text-base font-extrabold text-[#183D5D] flex items-center gap-2">
                <Truck className="h-4 w-4 text-[#C22026]" />
                Performa Profit per Driver & Armada Gerobak
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rekapitulasi laba kotor yang dihasilkan masing-masing gerobak pada periode {data.period.label}.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-bold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Driver</th>
                    <th className="px-4 py-3">ID Gerobak</th>
                    <th className="px-4 py-3 text-right">Transaksi</th>
                    <th className="px-4 py-3 text-right">Item Terjual</th>
                    <th className="px-4 py-3 text-right">Omzet</th>
                    <th className="px-4 py-3 text-right">Total HPP</th>
                    <th className="px-4 py-3 text-right">Gross Profit</th>
                    <th className="px-4 py-3 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {data.driverBreakdown.map((drv) => (
                    <tr key={drv.driverProfileId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {drv.fullName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {drv.driverCode}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                          {drv.cartCode}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-700">
                        {drv.ordersCount} trx
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-slate-900">
                        {drv.qtySold}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-[#183D5D]">
                        {formatRupiah(drv.revenue)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#C22026]">
                        {formatRupiah(drv.totalHpp)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-extrabold text-emerald-700">
                        {formatRupiah(drv.grossProfit)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                          {drv.marginPct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: PRODUCT HPP RECIPE BREAKDOWN CARDS */
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={recipeSearch}
                onChange={(e) => setRecipeSearch(e.target.value)}
                placeholder="Cari nama produk atau item komponen HPP (mis. espresso, susu, cup)..."
                className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#183D5D] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRecipeCategory("ALL")}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  recipeCategory === "ALL"
                    ? "bg-[#183D5D] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Semua ({data.productsCatalog.length})
              </button>
              {productCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setRecipeCategory(cat)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                    recipeCategory === cat
                      ? "bg-[#183D5D] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredCatalog.map((prod) => (
              <div
                key={prod.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#183D5D]/40"
              >
                <div>
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="h-14 w-14 rounded-xl border border-slate-200 object-cover bg-slate-50"
                      />
                      <div>
                        <span className="rounded-md bg-[#183D5D]/10 px-2 py-0.5 text-[11px] font-bold text-[#183D5D]">
                          {prod.category}
                        </span>
                        <h3 className="mt-1 text-base font-extrabold text-slate-900">
                          {prod.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Harga Jual:{" "}
                          <strong className="text-[#183D5D]">
                            {formatRupiah(prod.price)}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openHppEditor(prod)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#183D5D] px-3 py-2 text-xs font-bold text-white hover:bg-[#122e47] transition shrink-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Atur Item HPP
                    </button>
                  </div>

                  {/* Component Breakdown List */}
                  <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5">
                    <div className="flex items-center justify-between text-[11px] font-bold tracking-wider text-slate-500 uppercase mb-2">
                      <span>Rincian Item Penyusun HPP</span>
                      <span>Biaya / Porsi</span>
                    </div>

                    {prod.costItems.length === 0 ? (
                      <p className="py-2 text-xs italic text-slate-500">
                        Belum ada rincian komponen HPP yang dijabarkan. Klik &ldquo;Atur Item HPP&rdquo; untuk mengisi.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/70 text-xs">
                        {prod.costItems.map((ci) => (
                          <div
                            key={ci.id}
                            className="flex items-center justify-between py-1.5"
                          >
                            <div className="text-slate-800">
                              <span className="font-semibold">{ci.itemName}</span>
                              {ci.specNote ? (
                                <span className="ml-1.5 text-slate-500">
                                  ({ci.specNote})
                                </span>
                              ) : null}
                            </div>
                            <span className="font-bold text-slate-900">
                              {formatRupiah(ci.costAmount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Totals Footer */}
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                  <div className="rounded-xl bg-red-50/70 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">
                      Total HPP Produk
                    </div>
                    <div className="mt-0.5 text-sm font-extrabold text-[#C22026]">
                      {formatRupiah(prod.totalHpp)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/80 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">
                      Profit / Porsi
                    </div>
                    <div className="mt-0.5 text-sm font-extrabold text-emerald-800">
                      {formatRupiah(prod.unitProfit)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-100 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 uppercase">
                      Margin Kotor
                    </div>
                    <div className="mt-0.5 text-sm font-extrabold text-[#183D5D]">
                      {prod.marginPct}%
                    </div>
                  </div>
                </div>

                {prod.hppUpdatedAt ? (
                  <div className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    Terakhir diperbarui: {formatDateTimeId(prod.hppUpdatedAt)} WIB
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* HPP COMPONENT BREAKDOWN EDITOR MODAL */}
      {editProduct ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="rounded bg-[#183D5D]/10 px-2 py-0.5 text-xs font-bold text-[#183D5D]">
                  {editProduct.category}
                </span>
                <h3 className="mt-1 text-lg font-extrabold text-[#183D5D]">
                  Jabarkan Item HPP — {editProduct.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Harga jual menu saat ini:{" "}
                  <strong className="text-slate-800">
                    {formatRupiah(editProduct.price)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditProduct(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHpp} className="mt-4 space-y-4">
              <div className="space-y-2.5">
                <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <div className="col-span-5">Nama Item Komponen HPP *</div>
                  <div className="col-span-3">Takaran (Opsional)</div>
                  <div className="col-span-3">Biaya HPP (Rp) *</div>
                  <div className="col-span-1 text-center">#</div>
                </div>

                {costRows.map((row) => (
                  <div
                    key={row.localId}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <div className="col-span-5">
                      <input
                        type="text"
                        required
                        value={row.itemName}
                        onChange={(e) =>
                          updateCostRow(row.localId, "itemName", e.target.value)
                        }
                        placeholder="Mis. Espresso / Susu / Cup"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="text"
                        value={row.specNote}
                        onChange={(e) =>
                          updateCostRow(row.localId, "specNote", e.target.value)
                        }
                        placeholder="Mis. 18g / 120ml"
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:text-sm"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        required
                        value={row.costAmount}
                        onChange={(e) =>
                          updateCostRow(
                            row.localId,
                            "costAmount",
                            e.target.value
                          )
                        }
                        placeholder="2400"
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:text-sm font-bold text-slate-900"
                      />
                    </div>
                    <div className="col-span-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => removeCostRow(row.localId)}
                        title="Hapus baris"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Row & Quick Component Presets */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => addEmptyCostRow()}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#183D5D] bg-[#183D5D]/5 px-3 py-1.5 text-xs font-bold text-[#183D5D] hover:bg-[#183D5D]/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Komponen HPP
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addEmptyCostRow({
                      itemName: "Cup 14oz + Lid + Sedotan",
                      specNote: "1 set",
                      costAmount: "950",
                    })
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  + Cup & Sedotan (Rp 950)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addEmptyCostRow({
                      itemName: "Es Batu Kristal",
                      specNote: "1 porsi",
                      costAmount: "300",
                    })
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  + Es Batu (Rp 300)
                </button>
              </div>

              {/* Live Total HPP & Margin Preview */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-bold text-slate-600">
                    Total HPP Produk ({costRows.length} item):
                  </span>
                  <span className="text-lg font-extrabold text-[#C22026]">
                    {formatRupiah(liveEditorTotalHpp)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-sm">
                  <span className="font-bold text-slate-700">
                    Estimasi Profit per Porsi (Harga Jual{" "}
                    {formatRupiah(editProduct.price)}):
                  </span>
                  <span
                    className={`text-base font-extrabold ${
                      editProduct.price - liveEditorTotalHpp >= 0
                        ? "text-emerald-700"
                        : "text-red-600"
                    }`}
                  >
                    {formatRupiah(editProduct.price - liveEditorTotalHpp)} (
                    {calcMarginPercent(
                      editProduct.price - liveEditorTotalHpp,
                      editProduct.price
                    )}
                    %)
                  </span>
                </div>
              </div>

              {/* Historical Snapshot Option */}
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recalculatePastOrders}
                  onChange={(e) => setRecalculatePastOrders(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#183D5D]"
                />
                <span>
                  <strong>Terapkan juga ke transaksi yang sudah lewat</strong>{" "}
                  (centang hanya jika Anda sedang mengoreksi kesalahan input HPP awal. Jika tidak dicentang, perubahan harga bahan baku hanya berlaku untuk penjualan berikutnya agar laporan masa lalu tetap terkunci akurat).
                </span>
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditProduct(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingHpp}
                  className="rounded-xl bg-[#183D5D] px-5 py-2 text-sm font-bold text-white hover:bg-[#122e47] disabled:opacity-50"
                >
                  {savingHpp ? "Menyimpan..." : "Simpan Rincian HPP"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
