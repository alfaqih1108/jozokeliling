"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Clock, PackageCheck, Save, Sparkles, Truck } from "lucide-react";
import { formatDateTimeId, formatRupiah, getOperationalDateWib } from "@/lib/format";
import type { StockBundleData } from "@/lib/stock-query";

interface CartOption {
  id: string;
  cartCode: string;
  cartName: string;
  driverProfile: {
    driverCode: string;
    user: { fullName: string };
  } | null;
}

interface ProductWithVariants {
  id: string;
  name: string;
  category: string;
  price: number;
  imageUrl: string;
  isAvailable: boolean;
  parsedVariants: { temps: string[]; sugars: string[] };
}

interface StockRecord {
  id: string;
  stockDate: string;
  cartId: string;
  productId: string;
  variantKey: string;
  initialQty: number;
  remainingQty: number;
  updatedBy: string | null;
}

interface ShiftReturnProduct {
  productId: string;
  productName: string;
  category: string;
  variantKey: string;
  initialQty: number;
  soldQty: number;
  returnedQty: number;
}

interface ShiftHistoryRow {
  id: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  driverName: string;
  cartCode: string;
  openingCash: number;
  cashTotal: number;
  qrisTotal: number;
  grandTotal: number;
  expectedCashDeposit: number;
  closingCashReported: number | null;
  cashDifference: number | null;
  paidOrdersCount: number;
  notes: string | null;
  returnedProducts: ShiftReturnProduct[];
}

export function StockAllocationClient({
  initialBundle,
}: {
  initialBundle?: StockBundleData;
} = {}) {
  const defaultCartId = initialBundle?.carts[0]?.id || "";
  const [stockDate, setStockDate] = useState(
    initialBundle?.stockDate || getOperationalDateWib()
  );
  const [carts, setCarts] = useState<CartOption[]>(initialBundle?.carts ?? []);
  const [selectedCartId, setSelectedCartId] = useState(defaultCartId);
  const [products, setProducts] = useState<ProductWithVariants[]>(
    initialBundle?.products ?? []
  );
  const [stocks, setStocks] = useState<StockRecord[]>(
    initialBundle?.stocks ?? []
  );
  const [shiftHistory, setShiftHistory] = useState<ShiftHistoryRow[]>(
    initialBundle?.shiftHistory ?? []
  );
  const [draftQty, setDraftQty] = useState<Record<string, number>>(() => {
    const nextDraft: Record<string, number> = {};
    if (initialBundle && defaultCartId) {
      for (const s of initialBundle.stocks) {
        if (s.cartId === defaultCartId) {
          nextDraft[`${s.productId}__${s.variantKey}`] = s.initialQty;
        }
      }
    }
    return nextDraft;
  });
  const [loading, setLoading] = useState(!initialBundle);
  const skipFirstFetchRef = useRef(Boolean(initialBundle));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fetchStockBundle = useCallback(async (dateVal: string, cartVal: string) => {
    const params = new URLSearchParams({ date: dateVal });
    if (cartVal) params.set("cartId", cartVal);
    const res = await fetch(`/api/stock?${params.toString()}`, {
      cache: "no-store",
    });
    return await res.json();
  }, []);

  const loadData = useCallback(
    async (dateVal = stockDate, cartVal = selectedCartId) => {
      setLoading(true);
      try {
        const data = await fetchStockBundle(dateVal, cartVal);
        const fetchedCarts: CartOption[] = data.carts || [];
        const fetchedProducts: ProductWithVariants[] = data.products || [];
        const fetchedStocks: StockRecord[] = data.stocks || [];

        const activeCartId = cartVal || fetchedCarts[0]?.id || "";
        setCarts(fetchedCarts);
        if (!cartVal && activeCartId) setSelectedCartId(activeCartId);
        setProducts(fetchedProducts);
        setStocks(fetchedStocks);
        setShiftHistory(data.shiftHistory || []);

        const nextDraft: Record<string, number> = {};
        for (const s of fetchedStocks) {
          if (s.cartId === activeCartId) {
            nextDraft[`${s.productId}__${s.variantKey}`] = s.initialQty;
          }
        }
        setDraftQty(nextDraft);
      } finally {
        setLoading(false);
      }
    },
    [fetchStockBundle, stockDate, selectedCartId]
  );

  useEffect(() => {
    if (skipFirstFetchRef.current) {
      skipFirstFetchRef.current = false;
      return;
    }
    let active = true;
    setLoading(true);
    fetchStockBundle(stockDate, selectedCartId)
      .then((data) => {
        if (!active) return;
        const fetchedCarts: CartOption[] = data.carts || [];
        const fetchedProducts: ProductWithVariants[] = data.products || [];
        const fetchedStocks: StockRecord[] = data.stocks || [];

        const activeCartId = selectedCartId || fetchedCarts[0]?.id || "";
        setCarts(fetchedCarts);
        if (!selectedCartId && activeCartId) setSelectedCartId(activeCartId);
        setProducts(fetchedProducts);
        setStocks(fetchedStocks);
        setShiftHistory(data.shiftHistory || []);

        const nextDraft: Record<string, number> = {};
        for (const s of fetchedStocks) {
          if (s.cartId === activeCartId) {
            nextDraft[`${s.productId}__${s.variantKey}`] = s.initialQty;
          }
        }
        setDraftQty(nextDraft);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchStockBundle, stockDate, selectedCartId]);

  const stockLookup = useMemo(() => {
    const map = new Map<string, StockRecord>();
    for (const s of stocks) {
      if (s.cartId === selectedCartId) {
        map.set(`${s.productId}__${s.variantKey}`, s);
      }
    }
    return map;
  }, [stocks, selectedCartId]);

  async function handleSaveAll() {
    if (!selectedCartId) return;
    setSaving(true);
    setMsg(null);
    try {
      const entries: {
        cartId: string;
        productId: string;
        variantKey: string;
        initialQty: number;
      }[] = [];

      for (const prod of products) {
        const keys =
          prod.parsedVariants.temps.length > 0
            ? prod.parsedVariants.temps
            : ["ALL"];
        for (const vk of keys) {
          const mapKey = `${prod.id}__${vk}`;
          entries.push({
            cartId: selectedCartId,
            productId: prod.id,
            variantKey: vk,
            initialQty: draftQty[mapKey] ?? 0,
          });
        }
      }

      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stockDate, entries }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Gagal menyimpan stok.");
        return;
      }
      setMsg("Stok awal harian gerobak berhasil disimpan & tersinkron ke POS driver.");
      await loadData(stockDate, selectedCartId);
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyDefault() {
    if (!selectedCartId) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPLY_DEFAULT",
          stockDate,
          cartId: selectedCartId,
        }),
      });
      if (res.ok) {
        setMsg("Kuota stok standar harian berhasil diterapkan ke gerobak terpilih.");
        await loadData(stockDate, selectedCartId);
      }
    } finally {
      setSaving(false);
    }
  }

  const selectedCart = carts.find((c) => c.id === selectedCartId);

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded-xl border-2 border-[#163F5B] bg-[#F7F4ED] px-4 py-3 text-sm font-bold text-[#163F5B]">
          {msg}
        </div>
      )}

      {/* Filter & Actions */}
      <div className="bg-white border-2 border-[#163F5B] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Tanggal Operasional
            </label>
            <input
              type="date"
              value={stockDate}
              onChange={(e) => setStockDate(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-bold text-[#163F5B]"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Pilih Gerobak (ID Gerobak & Driver)
            </label>
            <select
              value={selectedCartId}
              onChange={(e) => setSelectedCartId(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#163F5B] bg-white font-bold text-[#163F5B]"
            >
              {carts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.cartCode} —{" "}
                  {c.driverProfile
                    ? `${c.driverProfile.user.fullName} (${c.driverProfile.driverCode})`
                    : c.cartName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleApplyDefault}
            disabled={saving || !selectedCartId}
            className="min-h-[48px] px-4 rounded-xl border-2 border-[#163F5B] bg-[#F7F4ED] text-[#163F5B] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#C22026]" />
            <span>Isi Kuota Standar</span>
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving || !selectedCartId}
            className="min-h-[48px] px-5 rounded-xl bg-[#C22026] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Menyimpan..." : "Simpan Stok Gerobak"}</span>
          </button>
        </div>
      </div>

      {selectedCart && (
        <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#163F5B]">
            <Truck className="w-4 h-4 text-[#C22026]" />
            <span>
              {selectedCart.cartCode} ({selectedCart.cartName})
            </span>
          </div>
          <span className="text-[#64748B]">
            Driver:{" "}
            <strong className="text-[#163F5B]">
              {selectedCart.driverProfile?.user.fullName || "Belum Ada Driver"}
            </strong>
          </span>
        </div>
      )}

      {/* Product & Variant Stock Matrix */}
      {loading ? (
        <div className="rounded-2xl border-2 border-slate-200 p-10 text-center text-sm text-[#64748B]">
          Memuat alokasi stok gerobak...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {products.map((prod) => {
            const keys =
              prod.parsedVariants.temps.length > 0
                ? prod.parsedVariants.temps
                : ["ALL"];

            return (
              <div
                key={prod.id}
                className="rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 space-y-3"
              >
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={prod.imageUrl}
                    alt={prod.name}
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-[#F7F4ED] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-extrabold uppercase text-[#64748B]">
                      {prod.category}
                    </span>
                    <h3 className="font-extrabold text-sm text-[#163F5B] truncate">
                      {prod.name}
                    </h3>
                    <p className="text-sm font-extrabold text-[#C22026]">
                      {formatRupiah(prod.price)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  {keys.map((vk) => {
                    const mapKey = `${prod.id}__${vk}`;
                    const rec = stockLookup.get(mapKey);
                    const sold = rec
                      ? Math.max(0, rec.initialQty - rec.remainingQty)
                      : 0;
                    const currentDraft = draftQty[mapKey] ?? 0;
                    const projectedRemain = Math.max(0, currentDraft - sold);

                    return (
                      <div
                        key={vk}
                        className="flex items-center justify-between gap-3 rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[#163F5B] flex items-center gap-1.5">
                            <PackageCheck className="w-3.5 h-3.5 text-[#C22026]" />
                            Varian: {vk === "ALL" ? "Standar" : vk}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            Terjual: <strong className="text-[#0F293A]">{sold}</strong> • Sisa di POS:{" "}
                            <strong
                              className={
                                projectedRemain > 0
                                  ? "text-emerald-700"
                                  : "text-[#C22026]"
                              }
                            >
                              {projectedRemain}
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-bold text-[#64748B]">
                            Stok Awal:
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={currentDraft}
                            onChange={(e) =>
                              setDraftQty((prev) => ({
                                ...prev,
                                [mapKey]: Math.max(
                                  0,
                                  Number.parseInt(e.target.value || "0", 10) || 0
                                ),
                              }))
                            }
                            className="w-20 min-h-[42px] px-2.5 rounded-xl border-2 border-[#163F5B]/40 bg-white text-center font-extrabold text-sm text-[#163F5B]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Riwayat Tutup Shift, Setoran Kas & Pengembalian Produk */}
      {!loading && selectedCart && (
        <div className="rounded-2xl border-2 border-[#163F5B]/25 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-extrabold text-[#163F5B] flex items-center gap-2">
                <Banknote className="w-5 h-5 text-[#C22026]" />
                Riwayat Tutup Shift, Setoran Kas &amp; Pengembalian Produk
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Rekapitulasi shift untuk{" "}
                <strong className="text-[#163F5B]">
                  {selectedCart.driverProfile?.user.fullName || selectedCart.cartCode}
                </strong>{" "}
                pada tanggal operasional <strong>{stockDate}</strong>.
              </p>
            </div>
            <span className="rounded-full bg-[#F7F4ED] border border-[#163F5B]/20 px-3 py-1 text-xs font-extrabold text-[#163F5B]">
              {shiftHistory.length} Shift Ditemukan
            </span>
          </div>

          {shiftHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-[#64748B]">
              Tidak ada riwayat shift untuk gerobak ini pada tanggal{" "}
              <strong>{stockDate}</strong>.
            </div>
          ) : (
            <div className="space-y-4">
              {shiftHistory.map((sh) => {
                const totalReturnedQty = sh.returnedProducts.reduce(
                  (sum, p) => sum + p.returnedQty,
                  0
                );
                return (
                  <div
                    key={sh.id}
                    className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-4"
                  >
                    {/* Header Shift */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                            sh.status === "CLOSED"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {sh.status === "CLOSED" ? "SHIFT DITUTUP" : "SHIFT AKTIF"}
                        </span>
                        <span className="font-bold text-[#163F5B]">
                          {sh.driverName} ({sh.cartCode})
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#64748B]">
                          <Clock className="w-3.5 h-3.5" />
                          Buka: {formatDateTimeId(sh.startedAt)} • Tutup:{" "}
                          {sh.endedAt ? formatDateTimeId(sh.endedAt) : "Belum tutup"}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-[#64748B]">
                        {sh.paidOrdersCount} Transaksi Lunas
                      </span>
                    </div>

                    {/* Ringkasan Kas & Pembayaran */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                      <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                        <p className="text-[10px] font-bold uppercase text-[#64748B]">
                          Kas Awal
                        </p>
                        <p className="font-extrabold text-[#163F5B] mt-0.5">
                          {formatRupiah(sh.openingCash)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                        <p className="text-[10px] font-bold uppercase text-[#64748B]">
                          Penjualan Tunai
                        </p>
                        <p className="font-extrabold text-[#163F5B] mt-0.5">
                          {formatRupiah(sh.cashTotal)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                        <p className="text-[10px] font-bold uppercase text-[#64748B]">
                          Penjualan QRIS
                        </p>
                        <p className="font-extrabold text-[#163F5B] mt-0.5">
                          {formatRupiah(sh.qrisTotal)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#F7F4ED] border border-[#163F5B]/20 p-2.5">
                        <p className="text-[10px] font-bold uppercase text-[#64748B]">
                          Wajib Disetor
                        </p>
                        <p className="font-extrabold text-[#163F5B] mt-0.5">
                          {formatRupiah(sh.expectedCashDeposit)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
                        <p className="text-[10px] font-bold uppercase text-emerald-800">
                          Kas Disetor Driver
                        </p>
                        <p className="font-extrabold text-emerald-800 mt-0.5">
                          {sh.closingCashReported !== null
                            ? formatRupiah(sh.closingCashReported)
                            : "-"}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                        <p className="text-[10px] font-bold uppercase text-[#64748B]">
                          Selisih Kas
                        </p>
                        <p
                          className={`font-extrabold mt-0.5 ${
                            sh.cashDifference === null
                              ? "text-slate-500"
                              : sh.cashDifference === 0
                              ? "text-emerald-700"
                              : "text-[#C22026]"
                          }`}
                        >
                          {sh.cashDifference === null
                            ? "-"
                            : sh.cashDifference === 0
                            ? "Sesuai (Rp 0)"
                            : `${sh.cashDifference > 0 ? "+" : ""}${formatRupiah(
                                sh.cashDifference
                              )}`}
                        </p>
                      </div>
                    </div>

                    {sh.notes && (
                      <p className="text-xs italic text-[#475569] bg-white rounded-lg border border-slate-200 px-3 py-2">
                        Catatan Driver: &ldquo;{sh.notes}&rdquo;
                      </p>
                    )}

                    {/* Daftar Produk yang Dikembalikan */}
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <span className="text-xs font-extrabold uppercase text-[#163F5B]">
                          Produk yang Dikembalikan Saat Tutup Shift
                        </span>
                        <span className="text-xs font-extrabold text-[#C22026]">
                          Total Kembali: {totalReturnedQty} Item
                        </span>
                      </div>
                      {sh.returnedProducts.length === 0 ? (
                        <p className="p-3.5 text-xs text-[#64748B] italic">
                          Tidak ada catatan stok produk untuk shift ini.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="min-w-full divide-y divide-slate-200 text-xs">
                            <thead className="bg-white text-[11px] font-bold uppercase text-[#64748B]">
                              <tr>
                                <th className="px-3.5 py-2 text-left">Menu Produk</th>
                                <th className="px-3.5 py-2 text-center">Varian</th>
                                <th className="px-3.5 py-2 text-right">Stok Awal</th>
                                <th className="px-3.5 py-2 text-right">Terjual</th>
                                <th className="px-3.5 py-2 text-right">Dikembalikan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {sh.returnedProducts.map((rp, idx) => (
                                <tr key={`${rp.productId}-${rp.variantKey}-${idx}`}>
                                  <td className="px-3.5 py-2 font-bold text-[#0F293A]">
                                    {rp.productName}
                                  </td>
                                  <td className="px-3.5 py-2 text-center text-[#64748B]">
                                    {rp.variantKey === "ALL" ? "Standar" : rp.variantKey}
                                  </td>
                                  <td className="px-3.5 py-2 text-right font-semibold">
                                    {rp.initialQty}
                                  </td>
                                  <td className="px-3.5 py-2 text-right font-semibold text-[#163F5B]">
                                    {rp.soldQty}
                                  </td>
                                  <td className="px-3.5 py-2 text-right font-extrabold text-amber-800">
                                    {rp.returnedQty}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
