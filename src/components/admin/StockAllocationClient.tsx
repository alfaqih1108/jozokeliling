"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { PackageCheck, Save, Sparkles, Truck } from "lucide-react";
import { formatRupiah, getOperationalDateWib } from "@/lib/format";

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

export function StockAllocationClient() {
  const [stockDate, setStockDate] = useState(getOperationalDateWib());
  const [carts, setCarts] = useState<CartOption[]>([]);
  const [selectedCartId, setSelectedCartId] = useState("");
  const [products, setProducts] = useState<ProductWithVariants[]>([]);
  const [stocks, setStocks] = useState<StockRecord[]>([]);
  const [draftQty, setDraftQty] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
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
    let active = true;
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
    </div>
  );
}
