"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { formatRupiah, formatTimeId } from "@/lib/format";

export interface CartMarkerData {
  cartId: string;
  cartCode: string;
  cartName: string;
  trackingStatus: "MOVING" | "IDLE" | "OFFLINE";
  cartRevenueToday: number;
  driver: {
    fullName: string;
    driverCode: string;
    assignedArea: string | null;
    qrisLabel: string;
    isShiftOpen: boolean;
  } | null;
  latestLocation: {
    latitude: number;
    longitude: number;
    speedMps: number | null;
    source: string;
    recordedAt: string;
  } | null;
}

export interface RoutePoint {
  lat: number;
  lng: number;
  source: string;
  recordedAt: string;
}

export interface SalesPin {
  id: string;
  orderNumber: string;
  totalAmount: number;
  paymentMethod: string;
  driverName: string;
  cartCode: string;
  lat: number;
  lng: number;
  createdAt: string;
}

export default function LeafletCartMap({
  carts,
  routePoints,
  salesPins,
  selectedCartId,
  showSalesPins,
}: {
  carts: CartMarkerData[];
  routePoints: RoutePoint[];
  salesPins: SalesPin[];
  selectedCartId: string;
  showSalesPins: boolean;
}) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [-6.2146, 106.8251],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    // Draw selected cart route polyline
    if (routePoints.length >= 2) {
      const latLngs: [number, number][] = routePoints.map((p) => [p.lat, p.lng]);
      L.polyline(latLngs, {
        color: "#C22026",
        weight: 4,
        opacity: 0.85,
        dashArray: "8 6",
      }).addTo(group);

      routePoints.forEach((pt, idx) => {
        L.circleMarker([pt.lat, pt.lng], {
          radius: idx === 0 ? 6 : 4,
          color: "#163F5B",
          fillColor: idx === 0 ? "#16A34A" : "#FFFFFF",
          fillOpacity: 1,
          weight: 2,
        })
          .bindPopup(
            `<div style="font-family:sans-serif;font-size:12px;">
              <strong>Titik Jejak #${idx + 1}</strong><br/>
              Waktu: ${formatTimeId(pt.recordedAt)}<br/>
              Sumber: ${pt.source}
            </div>`
          )
          .addTo(group);
      });
    }

    // Draw sales geotag pins
    if (showSalesPins) {
      for (const pin of salesPins) {
        const marker = L.circleMarker([pin.lat, pin.lng], {
          radius: 7,
          color: "#163F5B",
          fillColor: "#F59E0B",
          fillOpacity: 0.9,
          weight: 2,
        });
        marker.bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;">
            <strong style="color:#163F5B;">${pin.orderNumber}</strong><br/>
            Omzet: <strong style="color:#C22026;">${formatRupiah(pin.totalAmount)}</strong> (${pin.paymentMethod})<br/>
            Driver: ${pin.driverName} (${pin.cartCode})<br/>
            Jam: ${formatTimeId(pin.createdAt)}
          </div>`
        );
        marker.addTo(group);
      }
    }

    // Draw cart pins
    for (const cart of carts) {
      if (!cart.latestLocation) continue;
      const { latitude, longitude } = cart.latestLocation;
      boundsPoints.push([latitude, longitude]);

      const isSelected = cart.cartId === selectedCartId;
      const badgeColor =
        cart.trackingStatus === "MOVING"
          ? "#16A34A"
          : cart.trackingStatus === "IDLE"
          ? "#163F5B"
          : "#64748B";

      const icon = L.divIcon({
        className: "jozo-cart-pin",
        html: `<div style="
          background:${isSelected ? "#C22026" : badgeColor};
          color:#FFFFFF;
          border:2.5px solid #FFFFFF;
          box-shadow:0 3px 10px rgba(0,0,0,0.28);
          border-radius:999px;
          padding:4px 10px;
          font-size:11px;
          font-weight:800;
          white-space:nowrap;
          display:inline-flex;
          align-items:center;
          gap:4px;
        ">${cart.cartCode}</div>`,
        iconSize: [74, 28],
        iconAnchor: [37, 14],
      });

      const marker = L.marker([latitude, longitude], { icon });
      marker.bindPopup(
        `<div style="font-family:sans-serif;font-size:12px;min-width:190px;">
          <strong style="color:#163F5B;font-size:13px;">${cart.cartCode} — ${cart.cartName}</strong><br/>
          Driver: <strong>${cart.driver?.fullName || "Belum Ada"}</strong> (${cart.driver?.driverCode || "-"})<br/>
          QRIS: <code>${cart.driver?.qrisLabel || "-"}</code><br/>
          Omzet Hari Ini: <strong style="color:#C22026;">${formatRupiah(cart.cartRevenueToday)}</strong><br/>
          Update: ${formatTimeId(cart.latestLocation.recordedAt)} (${cart.latestLocation.source})
        </div>`
      );
      marker.addTo(group);
    }

    if (boundsPoints.length > 0) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
    }
  }, [carts, routePoints, salesPins, selectedCartId, showSalesPins]);

  return (
    <div
      ref={mapContainerRef}
      className="w-full h-[420px] lg:h-[540px] rounded-2xl border-2 border-[#163F5B] overflow-hidden z-10"
    />
  );
}
