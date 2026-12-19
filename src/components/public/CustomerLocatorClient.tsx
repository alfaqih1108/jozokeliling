"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Clock,
  Crosshair,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Truck,
} from "lucide-react";
import { JozoLogo, JozoSparkle } from "@/components/JozoLogo";
import { formatTimeId } from "@/lib/format";
import type { PublicCartLocationDto } from "@/lib/public-carts";
import type { CustomerCartMapItem } from "./LeafletCustomerMap";

const LeafletCustomerMap = dynamic(() => import("./LeafletCustomerMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[380px] sm:h-[440px] lg:h-[520px] rounded-2xl border-2 border-[#163F5B] bg-[#F8FAFC] flex items-center justify-center text-sm font-bold text-[#163F5B]">
      Memuat peta lokasi JOZO Keliling...
    </div>
  ),
});

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371e3;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDistanceLabel(meters: number | null): string {
  if (meters === null) return "Jarak belum terukur";
  if (meters < 1000) return `±${Math.round(meters)} m dari Anda`;
  return `±${(meters / 1000).toFixed(2)} km dari Anda`;
}

function buildDirectionHref(
  destLat: number,
  destLng: number,
  origin: { lat: number; lng: number } | null
): string {
  const base = `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}`;
  if (origin) {
    return `${base}&origin=${origin.lat},${origin.lng}`;
  }
  return base;
}

function getStatusBadge(status: "MOVING" | "IDLE" | "OFFLINE") {
  switch (status) {
    case "MOVING":
      return {
        label: "Sedang Melintas",
        cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
      };
    case "IDLE":
      return {
        label: "Siaga / Mangkal",
        cls: "bg-amber-100 text-amber-800 border-amber-200",
      };
    default:
      return {
        label: "Terakhir Terpantau",
        cls: "bg-slate-100 text-slate-600 border-slate-200",
      };
  }
}

export function CustomerLocatorClient({
  initialCarts,
  initialUpdatedAt,
}: {
  initialCarts: PublicCartLocationDto[];
  initialUpdatedAt: string;
}) {
  const [carts, setCarts] = useState<PublicCartLocationDto[]>(initialCarts);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [refreshing, setRefreshing] = useState(false);

  // Customer Geolocation state
  const [customerLoc, setCustomerLoc] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [geoStatus, setGeoStatus] = useState<
    "REQUESTING" | "GRANTED" | "DENIED" | "UNSUPPORTED"
  >("REQUESTING");

  const [selectedCartId, setSelectedCartId] = useState<string>("");
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    seq: number;
  } | null>(null);

  const requestCustomerLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoStatus("UNSUPPORTED");
      return;
    }

    setGeoStatus("REQUESTING");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomerLoc({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGeoStatus("GRANTED");
      },
      () => {
        setGeoStatus("DENIED");
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      }
    );
  }, []);

  useEffect(() => {
    queueMicrotask(() => requestCustomerLocation());
  }, [requestCustomerLocation]);

  const refreshCarts = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/public/carts", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCarts(data.carts || []);
        if (data.updatedAt) setUpdatedAt(data.updatedAt);
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  // Real-time refresh every 15 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      void refreshCarts(true);
    }, 15000);
    return () => clearInterval(timer);
  }, [refreshCarts]);

  // Enrich carts with Haversine distance and sort nearest + online first
  const sortedCarts: CustomerCartMapItem[] = useMemo(() => {
    return carts
      .map((cart) => {
        const distanceMeters =
          customerLoc && cart.latestLocation
            ? haversineMeters(
                customerLoc.lat,
                customerLoc.lng,
                cart.latestLocation.latitude,
                cart.latestLocation.longitude
              )
            : null;
        return { ...cart, distanceMeters };
      })
      .sort((a, b) => {
        // Active carts with GPS always come before carts without GPS
        const aHasGps = a.latestLocation ? 1 : 0;
        const bHasGps = b.latestLocation ? 1 : 0;
        if (aHasGps !== bHasGps) return bHasGps - aHasGps;

        // Online carts prioritized over offline
        const aOnline = a.trackingStatus === "OFFLINE" ? 0 : 1;
        const bOnline = b.trackingStatus === "OFFLINE" ? 0 : 1;
        if (aOnline !== bOnline) return bOnline - aOnline;

        // Nearest distance first
        if (a.distanceMeters !== null && b.distanceMeters !== null) {
          return a.distanceMeters - b.distanceMeters;
        }
        return a.cartCode.localeCompare(b.cartCode);
      });
  }, [carts, customerLoc]);

  // Nearest cart with valid coordinates
  const nearestCart = useMemo(() => {
    return sortedCarts.find((c) => c.latestLocation !== null) || null;
  }, [sortedCarts]);

  const effectiveSelectedCartId =
    selectedCartId || nearestCart?.cartId || sortedCarts[0]?.cartId || "";

  const activeCount = useMemo(
    () => sortedCarts.filter((c) => c.trackingStatus !== "OFFLINE").length,
    [sortedCarts]
  );

  function focusOnMap(lat: number, lng: number, cartId?: string) {
    if (cartId) setSelectedCartId(cartId);
    setFocusTarget((prev) => ({ lat, lng, seq: (prev?.seq ?? 0) + 1 }));
  }

  return (
    <div className="min-h-screen bg-[#F7F4ED] text-[#0F293A]">
      {/* Public Brand Header */}
      <header className="sticky top-0 z-30 border-b-2 border-[#163F5B] bg-white/95 backdrop-blur-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <JozoLogo size="sm" showSubtitle={false} />
            <div className="border-l border-slate-200 pl-3">
              <div className="flex items-center gap-1.5">
                <JozoSparkle className="w-3.5 h-3.5" color="#C22026" />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C22026]">
                  Live Locator
                </span>
              </div>
              <h1 className="text-sm sm:text-base font-extrabold text-[#163F5B] leading-tight">
                Temukan Gerobak JOZO Keliling Terdekat
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={requestCustomerLocation}
              className={`min-h-[40px] px-3.5 rounded-xl border-2 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer ${
                geoStatus === "GRANTED"
                  ? "border-blue-600 bg-blue-50 text-blue-800"
                  : "border-[#C22026] bg-[#C22026] text-white hover:bg-[#a61b20]"
              }`}
            >
              <Crosshair className="w-4 h-4" />
              <span>
                {geoStatus === "GRANTED"
                  ? "Lokasi Anda Aktif"
                  : geoStatus === "REQUESTING"
                  ? "Mendeteksi Lokasi..."
                  : "Izinkan Lokasi Saya"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void refreshCarts(false)}
              disabled={refreshing}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#163F5B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-[#102e44] transition cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Location Permission Prompt / Nearest Cart Hero Banner */}
        {geoStatus !== "GRANTED" && (
          <div className="rounded-2xl border-2 border-[#163F5B] bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-blue-700" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#163F5B]">
                  {geoStatus === "REQUESTING"
                    ? "Izinkan akses lokasi di browser Anda..."
                    : "Aktifkan GPS untuk menemukan gerobak JOZO terdekat"}
                </p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {geoStatus === "DENIED"
                    ? "Izin lokasi belum aktif. Tekan tombol di samping lalu pilih 'Allow / Izinkan' pada browser agar kami bisa menghitung jarak dan rute terdekat."
                    : "Lokasi Anda hanya dipakai untuk menghitung jarak gerobak terdekat dan rute Google Maps."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestCustomerLocation}
              className="min-h-[42px] px-4 rounded-xl bg-[#C22026] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer hover:bg-[#a61b20]"
            >
              <Crosshair className="w-4 h-4" />
              <span>Aktifkan Lokasi Sekarang</span>
            </button>
          </div>
        )}

        {/* Nearest Cart Highlight Card */}
        {nearestCart && nearestCart.latestLocation && (
          <div className="rounded-2xl border-2 border-[#163F5B] bg-white p-4 sm:p-5 shadow-[5px_5px_0px_0px_#163F5B]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#C22026] px-3 py-0.5 text-[11px] font-extrabold text-white">
                    <JozoSparkle className="w-3 h-3" color="#FFFFFF" />
                    {customerLoc ? "GEROBAK JOZO TERDEKAT" : "GEROBAK JOZO AKTIF"}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                      getStatusBadge(nearestCart.trackingStatus).cls
                    }`}
                  >
                    {getStatusBadge(nearestCart.trackingStatus).label}
                  </span>
                  <span className="text-xs font-semibold text-[#64748B] inline-flex items-center gap-1">
                    <Radio className="w-3.5 h-3.5 text-emerald-600" />
                    {activeCount} dari {sortedCarts.length} armada siaga • Update{" "}
                    {formatTimeId(updatedAt)} WIB
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-extrabold text-[#163F5B]">
                  {nearestCart.cartCode} — {nearestCart.cartName}
                </h2>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-[#475569]">
                  {nearestCart.driverFirstName && (
                    <span>
                      Barista:{" "}
                      <strong className="text-[#163F5B]">
                        {nearestCart.driverFirstName}
                      </strong>
                    </span>
                  )}
                  {nearestCart.assignedArea && (
                    <span>
                      Area:{" "}
                      <strong className="text-[#163F5B]">
                        {nearestCart.assignedArea}
                      </strong>
                    </span>
                  )}
                  {customerLoc && (
                    <span className="font-extrabold text-[#C22026]">
                      {formatDistanceLabel(nearestCart.distanceMeters)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    focusOnMap(
                      nearestCart.latestLocation!.latitude,
                      nearestCart.latestLocation!.longitude,
                      nearestCart.cartId
                    )
                  }
                  className="min-h-[46px] px-4 rounded-xl border-2 border-[#163F5B] bg-white text-[#163F5B] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 hover:bg-[#F7F4ED] cursor-pointer"
                >
                  <MapPin className="w-4 h-4 text-[#C22026]" />
                  <span>Lihat di Peta</span>
                </button>

                <a
                  href={buildDirectionHref(
                    nearestCart.latestLocation.latitude,
                    nearestCart.latestLocation.longitude,
                    customerLoc
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[46px] px-5 rounded-xl bg-[#C22026] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm hover:bg-[#a61b20] transition"
                >
                  <Navigation className="w-4 h-4" />
                  <span>Get Direction</span>
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Map + Cart List Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Interactive Map */}
          <div className="lg:col-span-8 space-y-2.5">
            <LeafletCustomerMap
              carts={sortedCarts}
              customerLocation={customerLoc}
              selectedCartId={effectiveSelectedCartId}
              nearestCartId={nearestCart?.cartId ?? null}
              focusTarget={focusTarget}
              onSelectCart={(id) => setSelectedCartId(id)}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#475569] px-1">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" />
                  Lokasi Anda
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
                  Sedang Melintas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" />
                  Siaga / Mangkal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-[#C22026] inline-block" />
                  Gerobak Dipilih / Terdekat
                </span>
              </div>
              <span>Auto-update setiap 15 detik</span>
            </div>
          </div>

          {/* Cart List Sidebar */}
          <div className="lg:col-span-4 rounded-2xl border-2 border-[#163F5B]/25 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#163F5B] flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#C22026]" />
                <span>Daftar Gerobak JOZO ({sortedCarts.length})</span>
              </h3>
              {customerLoc && (
                <span className="text-[11px] font-bold text-emerald-700">
                  Urut Terdekat
                </span>
              )}
            </div>

            <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-0.5">
              {sortedCarts.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#64748B]">
                  Belum ada gerobak yang terhubung saat ini.
                </p>
              ) : (
                sortedCarts.map((cart) => {
                  const badge = getStatusBadge(cart.trackingStatus);
                  const isSelected = cart.cartId === effectiveSelectedCartId;
                  const isNearest = nearestCart?.cartId === cart.cartId;

                  return (
                    <div
                      key={cart.cartId}
                      onClick={() => {
                        if (cart.latestLocation) {
                          focusOnMap(
                            cart.latestLocation.latitude,
                            cart.latestLocation.longitude,
                            cart.cartId
                          );
                        } else {
                          setSelectedCartId(cart.cartId);
                        }
                      }}
                      className={`rounded-xl border-2 p-3 transition cursor-pointer space-y-2.5 ${
                        isSelected
                          ? "border-[#C22026] bg-[#C22026]/5"
                          : "border-slate-200 bg-white hover:border-[#163F5B]/40"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-extrabold text-[#163F5B]">
                              {cart.cartCode}
                            </span>
                            {isNearest && (
                              <span className="rounded bg-[#C22026] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                                TERDEKAT
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-extrabold text-[#0F293A] truncate mt-0.5">
                            {cart.cartName}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate">
                            {cart.driverFirstName
                              ? `Barista ${cart.driverFirstName}`
                              : "Armada JOZO"}
                            {cart.assignedArea ? ` • ${cart.assignedArea}` : ""}
                          </p>
                        </div>

                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {cart.latestLocation ? (
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                          <div className="text-[11px] text-[#475569]">
                            {cart.distanceMeters !== null ? (
                              <span className="font-extrabold text-[#C22026]">
                                {formatDistanceLabel(cart.distanceMeters)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatTimeId(cart.latestLocation.recordedAt)} WIB
                              </span>
                            )}
                          </div>

                          <a
                            href={buildDirectionHref(
                              cart.latestLocation.latitude,
                              cart.latestLocation.longitude,
                              customerLoc
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#163F5B] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#102e44] transition"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>Get Direction</span>
                          </a>
                        </div>
                      ) : (
                        <p className="text-[11px] italic text-slate-400 pt-1 border-t border-slate-100">
                          Sinyal GPS gerobak belum tersedia
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
