"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Navigation, Radio, RefreshCw, Truck } from "lucide-react";
import { formatRupiah, formatTimeId, getOperationalDateWib } from "@/lib/format";
import type {
  CartMarkerData,
  RoutePoint,
  SalesPin,
} from "./LeafletCartMap";

const LeafletCartMap = dynamic(() => import("./LeafletCartMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[420px] lg:h-[540px] rounded-2xl border-2 border-[#163F5B] bg-[#F8FAFC] flex items-center justify-center text-sm font-bold text-[#163F5B]">
      Memuat peta OpenStreetMap...
    </div>
  ),
});

export function TrackingClient() {
  const [carts, setCarts] = useState<CartMarkerData[]>([]);
  const [selectedCartId, setSelectedCartId] = useState("");
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [salesPins, setSalesPins] = useState<SalesPin[]>([]);
  const [showSalesPins, setShowSalesPins] = useState(true);
  const [date, setDate] = useState(() => getOperationalDateWib());
  const [loading, setLoading] = useState(true);

  const fetchTrackingData = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedCartId) params.set("cartId", selectedCartId);
    if (date) params.set("date", date);

    const res = await fetch(`/api/tracking/carts?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  }, [selectedCartId, date]);

  const loadTracking = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTrackingData();
      if (data) {
        setCarts(data.carts || []);
        setRoutePoints(data.routePoints || []);
        setSalesPins(data.salesPins || []);
        if (!selectedCartId && data.selectedCartId) {
          setSelectedCartId(data.selectedCartId);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [fetchTrackingData, selectedCartId]);

  useEffect(() => {
    let active = true;
    const run = () => {
      fetchTrackingData()
        .then((data) => {
          if (!active || !data) return;
          setCarts(data.carts || []);
          setRoutePoints(data.routePoints || []);
          setSalesPins(data.salesPins || []);
          if (!selectedCartId && data.selectedCartId) {
            setSelectedCartId(data.selectedCartId);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    run();
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        run();
      }
    }, 30000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [fetchTrackingData, selectedCartId]);

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border-2 border-[#163F5B] rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-extrabold uppercase text-[#64748B]">
              Tanggal Jejak Rute
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border-2 border-slate-200 text-xs font-bold text-[#163F5B]"
            />
          </div>
          <label className="min-h-[42px] px-3.5 rounded-xl border-2 border-slate-200 inline-flex items-center gap-2 text-xs font-bold text-[#163F5B] cursor-pointer mt-3 sm:mt-0">
            <input
              type="checkbox"
              checked={showSalesPins}
              onChange={(e) => setShowSalesPins(e.target.checked)}
              className="accent-[#C22026] w-4 h-4"
            />
            <span>Tampilkan Titik Transaksi ({salesPins.length})</span>
          </label>
        </div>

        <button
          onClick={loadTracking}
          disabled={loading}
          className="min-h-[44px] px-4 rounded-xl bg-[#163F5B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Posisi</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Live Map */}
        <div className="lg:col-span-8 space-y-3">
          <LeafletCartMap
            carts={carts}
            routePoints={routePoints}
            salesPins={salesPins}
            selectedCartId={selectedCartId}
            showSalesPins={showSalesPins}
          />
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B] px-1">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
              <span className="w-3 h-3 rounded-full bg-emerald-600" /> Bergerak
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-[#163F5B]">
              <span className="w-3 h-3 rounded-full bg-[#163F5B]" /> Mangkal / Siaga
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-[#C22026]">
              <span className="w-5 border-t-2 border-dashed border-[#C22026]" /> Jejak Rute Gerobak Terpilih
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-700">
              <span className="w-3 h-3 rounded-full bg-amber-500 border border-[#163F5B]" /> Titik Penjualan
            </span>
          </div>
        </div>

        {/* Cart List & Route Selector */}
        <div className="lg:col-span-4 space-y-3">
          <div className="rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#C22026]" />
              <h2 className="text-sm font-extrabold uppercase text-[#163F5B]">
                Armada Gerobak ({carts.length})
              </h2>
            </div>

            <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
              {carts.map((cart) => {
                const selected = cart.cartId === selectedCartId;
                return (
                  <button
                    key={cart.cartId}
                    type="button"
                    onClick={() => setSelectedCartId(cart.cartId)}
                    className={`w-full text-left rounded-xl border-2 p-3 transition-all cursor-pointer ${
                      selected
                        ? "border-[#C22026] bg-[#F7F4ED]"
                        : "border-slate-200 bg-white hover:border-[#163F5B]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#163F5B] text-white font-mono text-xs font-extrabold">
                        {cart.cartCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          cart.trackingStatus === "MOVING"
                            ? "bg-emerald-100 text-emerald-800"
                            : cart.trackingStatus === "IDLE"
                            ? "bg-blue-100 text-[#163F5B]"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {cart.trackingStatus}
                      </span>
                    </div>

                    <p className="font-extrabold text-sm text-[#163F5B] mt-1.5">
                      {cart.driver?.fullName || "Belum Ada Driver"}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      {cart.driver
                        ? `${cart.driver.driverCode} • ${cart.driver.assignedArea || "-"}`
                        : cart.cartName}
                    </p>

                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200/70 text-xs">
                      <span className="inline-flex items-center gap-1 text-[#64748B]">
                        <Navigation className="w-3 h-3 text-[#C22026]" />
                        {cart.latestLocation
                          ? formatTimeId(cart.latestLocation.recordedAt)
                          : "Belum ada sinyal"}
                      </span>
                      <span className="font-extrabold text-[#C22026]">
                        {formatRupiah(cart.cartRevenueToday)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#163F5B]/20 bg-[#F8FAFC] p-3.5 text-xs text-[#64748B] space-y-1">
            <p className="font-extrabold text-[#163F5B] inline-flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-[#C22026]" />
              Mode Hybrid GPS Aktif
            </p>
            <p>
              Saat ini melacak via Web GPS POS Driver (`POST /api/tracking/ping`) dan
              siap menerima data tracker IoT fisik per gerobak via `POST /api/tracking/ingest`.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
