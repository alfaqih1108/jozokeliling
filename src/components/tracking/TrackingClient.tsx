"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Award,
  Crosshair,
  Flame,
  MapPin,
  Navigation,
  Radio,
  Receipt,
  RefreshCw,
  Truck,
} from "lucide-react";
import {
  formatRupiah,
  formatTimeId,
  getOperationalDateWib,
} from "@/lib/format";
import type {
  CartMarkerData,
  RoutePoint,
  SalesPin,
  TopSpotMarker,
} from "./LeafletCartMap";

const LeafletCartMap = dynamic(() => import("./LeafletCartMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[420px] lg:h-[540px] rounded-2xl border-2 border-[#163F5B] bg-[#F8FAFC] flex items-center justify-center text-sm font-bold text-[#163F5B]">
      Memuat peta OpenStreetMap...
    </div>
  ),
});

interface HotspotItem extends TopSpotMarker {
  rank: number;
  spotKey: string;
  areaName: string;
  topDriverCode: string;
  topCartId: string;
  topDriverRevenue: number;
  topDriverOrders: number;
}

interface TopDriverItem {
  rank: number;
  driverProfileId: string;
  driverName: string;
  driverCode: string;
  assignedArea: string;
  cartId: string;
  cartCode: string;
  totalRevenue: number;
  orderCount: number;
}

interface DriverOrderHistoryRow {
  id: string;
  orderNumber: string;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  lat: number | null;
  lng: number | null;
  createdAt: string;
  cupCount: number;
  itemsSummary: string;
}

interface SelectedDriverHistory {
  cartId: string;
  cartCode: string;
  driverName: string | null;
  driverCode: string | null;
  assignedArea: string | null;
  paidRevenue: number;
  qrisRevenue: number;
  cashRevenue: number;
  paidCount: number;
  cupCount: number;
  orders: DriverOrderHistoryRow[];
}

const PERIOD_OPTIONS = [
  { key: "1d", label: "Per Hari (Default)" },
  { key: "7d", label: "Per Minggu" },
  { key: "90d", label: "Per 3 Bulan" },
] as const;

export function TrackingClient() {
  const [carts, setCarts] = useState<CartMarkerData[]>([]);
  const [selectedCartId, setSelectedCartId] = useState("");
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [salesPins, setSalesPins] = useState<SalesPin[]>([]);
  const [showSalesPins, setShowSalesPins] = useState(true);
  const [date, setDate] = useState(() => getOperationalDateWib());
  const [period, setPeriod] = useState<"1d" | "7d" | "90d">("1d");
  const [topSpots, setTopSpots] = useState<HotspotItem[]>([]);
  const [topDrivers, setTopDrivers] = useState<TopDriverItem[]>([]);
  const [driverHistory, setDriverHistory] =
    useState<SelectedDriverHistory | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    seq: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchTrackingData = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedCartId) params.set("cartId", selectedCartId);
    if (date) params.set("date", date);
    params.set("period", period);

    const res = await fetch(`/api/tracking/carts?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json();
  }, [selectedCartId, date, period]);

  const applyTrackingPayload = useCallback(
    (data: Record<string, unknown>) => {
      setCarts((data.carts as CartMarkerData[]) || []);
      setRoutePoints((data.routePoints as RoutePoint[]) || []);
      setSalesPins((data.salesPins as SalesPin[]) || []);
      const hs = data.hotspotSummary as
        | { topSpots?: HotspotItem[]; topDrivers?: TopDriverItem[] }
        | undefined;
      setTopSpots(hs?.topSpots || []);
      setTopDrivers(hs?.topDrivers || []);
      setDriverHistory(
        (data.selectedDriverHistory as SelectedDriverHistory) || null
      );
      if (!selectedCartId && typeof data.selectedCartId === "string" && data.selectedCartId) {
        setSelectedCartId(data.selectedCartId);
      }
    },
    [selectedCartId]
  );

  const loadTracking = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTrackingData();
      if (data) applyTrackingPayload(data);
    } finally {
      setLoading(false);
    }
  }, [fetchTrackingData, applyTrackingPayload]);

  useEffect(() => {
    let active = true;
    const run = () => {
      fetchTrackingData()
        .then((data) => {
          if (!active || !data) return;
          applyTrackingPayload(data);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    run();
    const interval = setInterval(() => {
      if (
        typeof document === "undefined" ||
        document.visibilityState === "visible"
      ) {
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
  }, [fetchTrackingData, applyTrackingPayload]);

  function flyToPoint(lat: number, lng: number) {
    setFocusTarget((prev) => ({ lat, lng, seq: (prev?.seq ?? 0) + 1 }));
  }

  const bestSpot = topSpots[0] ?? null;
  const bestDriver = topDrivers[0] ?? null;
  const periodLabel =
    period === "90d"
      ? "3 Bulan Terakhir"
      : period === "7d"
      ? "7 Hari Terakhir"
      : `Hari (${date})`;

  return (
    <div className="space-y-5">
      {/* Real-Time Top Hotspot & Top Driver Summary */}
      <div className="rounded-2xl border-2 border-[#163F5B] bg-white p-4 sm:p-5 shadow-[4px_4px_0px_0px_#163F5B] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#C22026] inline-flex items-center gap-1.5">
              <Flame className="w-4 h-4" />
              Ringkasan Real-Time Titik Sales & Driver Tertinggi
            </p>
            <p className="text-xs text-[#64748B] mt-0.5">
              Analisis otomatis lokasi keramaian transaksi dan kontribusi driver terbaik ({periodLabel}).
            </p>
          </div>

          <div className="inline-flex rounded-xl border-2 border-[#163F5B] p-1 bg-[#F8FAFC] w-fit">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`min-h-[38px] px-3 sm:px-3.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  period === opt.key
                    ? "bg-[#163F5B] text-white"
                    : "text-[#163F5B] hover:bg-[#F7F4ED]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card 1: Top Sales Spot (Titik Lokasi Tertinggi) */}
          <div className="rounded-2xl border-2 border-[#163F5B]/20 bg-[#F7F4ED]/60 p-4 flex flex-col justify-between gap-3">
            {bestSpot ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#C22026] text-white text-[10px] font-extrabold uppercase">
                      <MapPin className="w-3 h-3" /> Titik Sales Tertinggi #1
                    </span>
                    <h3 className="text-base font-extrabold text-[#163F5B] mt-1.5 truncate">
                      {bestSpot.shortArea}
                    </h3>
                    <p className="text-[11px] font-mono text-[#64748B]">
                      Koordinat: {bestSpot.centerLat.toFixed(4)},{" "}
                      {bestSpot.centerLng.toFixed(4)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-extrabold text-[#C22026]">
                      {formatRupiah(bestSpot.totalRevenue)}
                    </p>
                    <p className="text-[11px] font-bold text-[#64748B]">
                      {bestSpot.orderCount} transaksi di titik ini
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-[#163F5B]/15 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 text-xs">
                    <span className="text-[#64748B]">Driver pencetak di titik ini: </span>
                    <strong className="text-[#163F5B]">
                      {bestSpot.topDriverName} ({bestSpot.topCartCode})
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      flyToPoint(bestSpot.centerLat, bestSpot.centerLng)
                    }
                    className="min-h-[34px] px-3 rounded-lg bg-[#163F5B] text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer hover:bg-[#0F293A]"
                  >
                    <Crosshair className="w-3.5 h-3.5" /> Fokus Peta
                  </button>
                </div>

                {topSpots.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {topSpots.slice(1, 3).map((sp) => (
                      <button
                        key={sp.spotKey}
                        type="button"
                        onClick={() => flyToPoint(sp.centerLat, sp.centerLng)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#163F5B] text-[11px] font-semibold text-[#163F5B] cursor-pointer"
                      >
                        #{sp.rank} {sp.shortArea} •{" "}
                        <strong className="text-[#C22026]">
                          {formatRupiah(sp.totalRevenue)}
                        </strong>{" "}
                        ({sp.topDriverName})
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="py-4 text-center text-xs text-[#64748B]">
                Belum ada titik koordinat penjualan pada periode ini.
              </div>
            )}
          </div>

          {/* Card 2: Top Driver in Selected Period */}
          <div className="rounded-2xl border-2 border-[#163F5B]/20 bg-[#F8FAFC] p-4 flex flex-col justify-between gap-3">
            {bestDriver ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#163F5B] text-white text-[10px] font-extrabold uppercase">
                      <Award className="w-3 h-3 text-amber-300" /> Driver Omzet
                      Tertinggi #1
                    </span>
                    <h3 className="text-base font-extrabold text-[#163F5B] mt-1.5 truncate">
                      {bestDriver.driverName}
                    </h3>
                    <p className="text-xs text-[#64748B] truncate">
                      {bestDriver.driverCode} • {bestDriver.cartCode} •{" "}
                      {bestDriver.assignedArea}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-extrabold text-[#163F5B]">
                      {formatRupiah(bestDriver.totalRevenue)}
                    </p>
                    <p className="text-[11px] font-bold text-[#64748B]">
                      {bestDriver.orderCount} transaksi lunas
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-slate-200 p-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs text-[#64748B]">
                    Klik untuk pantau gerobak & riwayat jualan driver ini:
                  </span>
                  {bestDriver.cartId && (
                    <button
                      type="button"
                      onClick={() => setSelectedCartId(bestDriver.cartId)}
                      className="min-h-[34px] px-3 rounded-lg border-2 border-[#163F5B] bg-[#F7F4ED] text-[#163F5B] text-[11px] font-extrabold shrink-0 cursor-pointer hover:bg-[#163F5B] hover:text-white transition-colors"
                    >
                      Pilih Driver
                    </button>
                  )}
                </div>

                {topDrivers.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {topDrivers.slice(1, 3).map((drv) => (
                      <button
                        key={drv.driverProfileId}
                        type="button"
                        onClick={() => drv.cartId && setSelectedCartId(drv.cartId)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#163F5B] text-[11px] font-semibold text-[#163F5B] cursor-pointer"
                      >
                        #{drv.rank} {drv.driverName} ({drv.cartCode}) •{" "}
                        <strong className="text-[#C22026]">
                          {formatRupiah(drv.totalRevenue)}
                        </strong>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="py-4 text-center text-xs text-[#64748B]">
                Belum ada transaksi driver pada periode ini.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border-2 border-[#163F5B] rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-extrabold uppercase text-[#64748B]">
              Tanggal Jejak Rute & Riwayat Harian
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
            topSpot={bestSpot}
            focusTarget={focusTarget}
            onSelectCart={(id) => setSelectedCartId(id)}
          />
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B] px-1">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
              <span className="w-3 h-3 rounded-full bg-emerald-600" /> Bergerak
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-[#163F5B]">
              <span className="w-3 h-3 rounded-full bg-[#163F5B]" /> Mangkal /
              Siaga
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-[#C22026]">
              <span className="w-5 border-t-2 border-dashed border-[#C22026]" />{" "}
              Jejak Rute Gerobak Terpilih
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-700">
              <span className="w-3 h-3 rounded-full bg-amber-500 border border-[#163F5B]" />{" "}
              Titik Penjualan
            </span>
          </div>
        </div>

        {/* Cart List & Route Selector */}
        <div className="lg:col-span-4 space-y-3">
          <div className="rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="w-5 h-5 text-[#C22026]" />
                <h2 className="text-sm font-extrabold uppercase text-[#163F5B]">
                  Armada Gerobak ({carts.length})
                </h2>
              </div>
              <span className="text-[10px] font-bold text-[#64748B]">
                Klik untuk riwayat
              </span>
            </div>

            <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
              {carts.map((cart) => {
                const selected = cart.cartId === selectedCartId;
                return (
                  <button
                    key={cart.cartId}
                    type="button"
                    onClick={() => {
                      setSelectedCartId(cart.cartId);
                      if (cart.latestLocation) {
                        flyToPoint(
                          cart.latestLocation.latitude,
                          cart.latestLocation.longitude
                        );
                      }
                    }}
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
                        ? `${cart.driver.driverCode} • ${
                            cart.driver.assignedArea || "-"
                          }`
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
              Melacak via Web GPS POS Driver (`POST /api/tracking/ping`) dan siap
              menerima tracker IoT fisik per gerobak via `POST /api/tracking/ingest`.
            </p>
          </div>
        </div>
      </div>

      {/* Selected Driver's Running-Day Sales History */}
      {driverHistory && (
        <div className="rounded-2xl border-2 border-[#163F5B] bg-white overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-[#F8FAFC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#C22026]" />
                <h2 className="text-base font-extrabold text-[#163F5B]">
                  Riwayat Penjualan Hari Berjalan ({date}) —{" "}
                  {driverHistory.driverName
                    ? `${driverHistory.driverName} (${driverHistory.cartCode})`
                    : driverHistory.cartCode}
                </h2>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                {driverHistory.driverName
                  ? `Kode Driver: ${driverHistory.driverCode} • Rute/Area: ${
                      driverHistory.assignedArea || "-"
                    }`
                  : "Gerobak ini belum ditautkan ke akun driver aktif."}
              </p>
            </div>

            {driverHistory.driverName && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-3 py-1.5 rounded-xl bg-white border-2 border-[#163F5B] font-extrabold text-[#163F5B]">
                  Total Lunas:{" "}
                  <span className="text-[#C22026]">
                    {formatRupiah(driverHistory.paidRevenue)}
                  </span>{" "}
                  ({driverHistory.paidCount} trx • {driverHistory.cupCount} item)
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-bold text-[#163F5B]">
                  QRIS: {formatRupiah(driverHistory.qrisRevenue)}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-bold text-[#64748B]">
                  Tunai: {formatRupiah(driverHistory.cashRevenue)}
                </span>
              </div>
            )}
          </div>

          <div className="p-4 sm:p-5">
            {!driverHistory.driverName ? (
              <p className="text-sm text-[#64748B] text-center py-6">
                Pilih gerobak yang memiliki driver aktif untuk melihat riwayat
                penjualan hari berjalan.
              </p>
            ) : driverHistory.orders.length === 0 ? (
              <p className="text-sm text-[#64748B] text-center py-6">
                Belum ada transaksi tercatat untuk{" "}
                <strong>{driverHistory.driverName}</strong> pada tanggal{" "}
                <strong>{date}</strong>.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {driverHistory.orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-xl border border-slate-200 hover:border-[#163F5B]/40 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#163F5B]">
                          {ord.orderNumber}
                        </span>
                        <span className="text-xs font-bold text-[#64748B]">
                          • Jam {formatTimeId(ord.createdAt)} WIB
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            ord.paymentMethod === "QRIS"
                              ? "bg-[#163F5B]/10 text-[#163F5B]"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {ord.paymentMethod}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            ord.paymentStatus === "PAID"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {ord.paymentStatus === "PAID" ? "LUNAS" : "MENUNGGU"}
                        </span>
                      </div>
                      <p className="text-xs text-[#0F293A] font-medium mt-1">
                        {ord.itemsSummary}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      {ord.lat !== null && ord.lng !== null && (
                        <button
                          type="button"
                          onClick={() => flyToPoint(ord.lat!, ord.lng!)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-[#163F5B]/30 bg-[#F7F4ED] text-[#163F5B] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#163F5B] hover:text-white transition-colors"
                        >
                          <MapPin className="w-3 h-3" /> Titik Jual
                        </button>
                      )}
                      <p className="text-sm sm:text-base font-extrabold text-[#C22026]">
                        {formatRupiah(ord.totalAmount)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
