"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Radio, Truck } from "lucide-react";

interface CartItem {
  id: string;
  cartCode: string;
  cartName: string;
  plateOrSerial: string | null;
  gpsDeviceId: string | null;
  condition: string;
  notes: string | null;
  driverProfile: {
    driverCode: string;
    user: { fullName: string; username: string };
  } | null;
}

export function HrdCartsClient() {
  const [carts, setCarts] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cartCode, setCartCode] = useState("");
  const [cartName, setCartName] = useState("");
  const [plateOrSerial, setPlateOrSerial] = useState("");
  const [gpsDeviceId, setGpsDeviceId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fetchCartsData = useCallback(async () => {
    const res = await fetch("/api/hrd/carts", { cache: "no-store" });
    const data = await res.json();
    return (data.carts || []) as CartItem[];
  }, []);

  const loadCarts = useCallback(async () => {
    setLoading(true);
    try {
      setCarts(await fetchCartsData());
    } finally {
      setLoading(false);
    }
  }, [fetchCartsData]);

  useEffect(() => {
    let active = true;
    fetchCartsData()
      .then((items) => {
        if (active) setCarts(items);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchCartsData]);

  async function handleCreateCart(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/hrd/carts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cartCode,
          cartName,
          plateOrSerial,
          gpsDeviceId,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Gagal menambah gerobak.");
        return;
      }
      setCartCode("");
      setCartName("");
      setPlateOrSerial("");
      setGpsDeviceId("");
      setNotes("");
      setMsg(`Unit gerobak ${data.cart.cartCode} berhasil ditambahkan.`);
      await loadCarts();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 bg-white border-2 border-[#163F5B] rounded-2xl p-5 h-fit">
        <div className="flex items-center gap-2 mb-4">
          <Truck className="w-5 h-5 text-[#C22026]" />
          <h2 className="text-base font-extrabold text-[#163F5B]">
            Tambah Unit Gerobak (ID Gerobak)
          </h2>
        </div>
        {msg && (
          <div className="mb-4 rounded-xl border border-[#163F5B] bg-[#F7F4ED] px-3.5 py-2.5 text-xs font-bold text-[#163F5B]">
            {msg}
          </div>
        )}
        <form onSubmit={handleCreateCart} className="space-y-3.5">
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              ID Gerobak (Kosongkan untuk auto GRB-xxx)
            </label>
            <input
              type="text"
              value={cartCode}
              onChange={(e) => setCartCode(e.target.value.toUpperCase())}
              placeholder="cth: GRB-005"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-mono font-bold focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Nama Unit Gerobak *
            </label>
            <input
              type="text"
              required
              value={cartName}
              onChange={(e) => setCartName(e.target.value)}
              placeholder="cth: Gerobak Listrik Jozo 05"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Nomor Seri / Rangka
            </label>
            <input
              type="text"
              value={plateOrSerial}
              onChange={(e) => setPlateOrSerial(e.target.value)}
              placeholder="cth: JL-E-2026-005"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              ID Hardware GPS (Opsional Hybrid)
            </label>
            <input
              type="text"
              value={gpsDeviceId}
              onChange={(e) => setGpsDeviceId(e.target.value)}
              placeholder="cth: GPS-DEV-005"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white font-mono focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase text-[#163F5B] mb-1">
              Catatan
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Kondisi atau rute unit"
              className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-slate-300 bg-white focus:border-[#163F5B] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-xl bg-[#C22026] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? "Menyimpan..." : "Simpan Gerobak"}</span>
          </button>
        </form>
      </div>

      <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 h-fit">
        {loading ? (
          <div className="sm:col-span-2 rounded-2xl border-2 border-slate-200 p-8 text-center text-sm text-[#64748B]">
            Memuat armada gerobak...
          </div>
        ) : (
          carts.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#163F5B] text-white font-mono text-xs font-extrabold">
                    {c.cartCode}
                  </span>
                  <h3 className="font-extrabold text-base text-[#163F5B] mt-2">
                    {c.cartName}
                  </h3>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                    c.condition === "READY"
                      ? "bg-emerald-100 text-emerald-800"
                      : c.condition === "IN_USE"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {c.condition}
                </span>
              </div>

              <div className="text-xs text-[#64748B] space-y-1">
                <p>
                  Seri: <span className="font-mono text-[#0F293A]">{c.plateOrSerial || "-"}</span>
                </p>
                <p className="inline-flex items-center gap-1">
                  <Radio className="w-3.5 h-3.5 text-[#C22026]" />
                  GPS Device:{" "}
                  <span className="font-mono font-bold text-[#163F5B]">
                    {c.gpsDeviceId || "Web POS GPS"}
                  </span>
                </p>
                <p>
                  Pemegang Aktif:{" "}
                  <span className="font-bold text-[#163F5B]">
                    {c.driverProfile
                      ? `${c.driverProfile.user.fullName} (${c.driverProfile.driverCode})`
                      : "Tersedia"}
                  </span>
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
