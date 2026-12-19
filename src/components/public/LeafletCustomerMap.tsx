"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { formatTimeId } from "@/lib/format";
import type { PublicCartLocationDto } from "@/lib/public-carts";

export interface CustomerCartMapItem extends PublicCartLocationDto {
  distanceMeters: number | null;
}

function formatDistanceShort(meters: number | null): string {
  if (meters === null) return "-";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function buildGoogleMapsDirectionUrl(
  destLat: number,
  destLng: number,
  customerLoc: { lat: number; lng: number } | null
): string {
  const base = `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}`;
  if (customerLoc) {
    return `${base}&origin=${customerLoc.lat},${customerLoc.lng}`;
  }
  return base;
}

export default function LeafletCustomerMap({
  carts,
  customerLocation,
  selectedCartId,
  nearestCartId,
  focusTarget,
  onSelectCart,
}: {
  carts: CustomerCartMapItem[];
  customerLocation: { lat: number; lng: number } | null;
  selectedCartId: string;
  nearestCartId: string | null;
  focusTarget?: { lat: number; lng: number; seq: number } | null;
  onSelectCart?: (cartId: string) => void;
}) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const didInitialFitRef = useRef(false);
  const didFitWithCustomerRef = useRef(false);
  const onSelectCartRef = useRef(onSelectCart);

  useEffect(() => {
    onSelectCartRef.current = onSelectCart;
  }, [onSelectCart]);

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
    const bounds: [number, number][] = [];

    // 1. Customer Location Pin + Accuracy Halo
    if (customerLocation) {
      bounds.push([customerLocation.lat, customerLocation.lng]);

      L.circle([customerLocation.lat, customerLocation.lng], {
        radius: 120,
        color: "#2563EB",
        fillColor: "#3B82F6",
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(group);

      const userIcon = L.divIcon({
        className: "jozo-customer-pin",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
            <div style="width:18px;height:18px;border-radius:9999px;background:#2563EB;border:3px solid #FFFFFF;box-shadow:0 3px 10px rgba(37,99,235,0.45);"></div>
            <div style="margin-top:3px;background:#1E3A8A;color:#FFFFFF;font-size:10px;font-weight:800;padding:2px 7px;border-radius:9999px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);">
              Lokasi Anda
            </div>
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      L.marker([customerLocation.lat, customerLocation.lng], {
        icon: userIcon,
        zIndexOffset: 900,
      })
        .bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;">
            <strong style="color:#1E3A8A;">Lokasi Anda Saat Ini</strong><br/>
            <span style="color:#475569;">${customerLocation.lat.toFixed(5)}, ${customerLocation.lng.toFixed(5)}</span>
          </div>`
        )
        .addTo(group);
    }

    // 2. Dashed guidance line from customer to selected (or nearest) cart
    const highlightedCart =
      carts.find((c) => c.cartId === selectedCartId && c.latestLocation) ||
      carts.find((c) => c.cartId === nearestCartId && c.latestLocation);

    if (customerLocation && highlightedCart?.latestLocation) {
      L.polyline(
        [
          [customerLocation.lat, customerLocation.lng],
          [
            highlightedCart.latestLocation.latitude,
            highlightedCart.latestLocation.longitude,
          ],
        ],
        {
          color: "#C22026",
          weight: 2.5,
          dashArray: "7, 7",
          opacity: 0.75,
        }
      ).addTo(group);
    }

    // 3. JOZO Cart Markers
    carts.forEach((cart) => {
      if (!cart.latestLocation) return;
      const { latitude, longitude, recordedAt } = cart.latestLocation;
      bounds.push([latitude, longitude]);

      const isSelected = cart.cartId === selectedCartId;
      const isNearest = cart.cartId === nearestCartId;

      const bgColor = isSelected
        ? "#C22026"
        : cart.trackingStatus === "OFFLINE"
        ? "#64748B"
        : "#163F5B";
      const dotColor =
        cart.trackingStatus === "MOVING"
          ? "#10B981"
          : cart.trackingStatus === "IDLE"
          ? "#F59E0B"
          : "#CBD5E1";

      const statusText =
        cart.trackingStatus === "MOVING"
          ? "Sedang Melintas"
          : cart.trackingStatus === "IDLE"
          ? "Siaga / Mangkal"
          : "Terakhir Terpantau";

      const badgeLabel = isNearest
        ? `${cart.cartCode} • TERDEKAT`
        : cart.cartCode;

      const icon = L.divIcon({
        className: "jozo-public-cart-marker",
        html: `
          <div style="
            display:flex;align-items:center;gap:6px;
            background:${bgColor};color:#fff;
            padding:5px 10px;border-radius:9999px;
            border:2px solid #fff;
            box-shadow:0 4px 12px rgba(15,41,58,0.32);
            font-weight:800;font-size:11px;white-space:nowrap;
            transform:translate(-50%,-50%);
          ">
            <span style="width:8px;height:8px;border-radius:9999px;background:${dotColor};display:inline-block;"></span>
            <span>${badgeLabel}</span>
          </div>
        `,
        iconSize: [110, 30],
        iconAnchor: [55, 15],
      });

      const dirUrl = buildGoogleMapsDirectionUrl(
        latitude,
        longitude,
        customerLocation
      );

      const marker = L.marker([latitude, longitude], {
        icon,
        zIndexOffset: isSelected ? 800 : isNearest ? 700 : 500,
      }).addTo(group);

      marker.on("click", () => {
        onSelectCartRef.current?.(cart.cartId);
      });

      marker.bindPopup(`
        <div style="min-width:210px;font-family:sans-serif;line-height:1.45;">
          <div style="font-weight:800;font-size:13px;color:#163F5B;">
            ${cart.cartCode} — ${cart.cartName}
          </div>
          <div style="font-size:11px;color:#475569;margin-top:2px;">
            ${cart.driverFirstName ? `Barista: <strong>${cart.driverFirstName}</strong>` : "Armada JOZO"}
            ${cart.assignedArea ? ` • ${cart.assignedArea}` : ""}
          </div>
          <div style="font-size:11px;margin-top:4px;color:#0F293A;">
            Status: <strong>${statusText}</strong>
            ${cart.distanceMeters !== null ? ` • Jarak: <strong style="color:#C22026;">${formatDistanceShort(cart.distanceMeters)}</strong>` : ""}
          </div>
          <div style="font-size:10px;color:#64748B;margin-top:2px;">
            Update lokasi: ${formatTimeId(recordedAt)} WIB
          </div>
          <a href="${dirUrl}" target="_blank" rel="noopener noreferrer"
             style="display:inline-block;margin-top:8px;width:100%;text-align:center;background:#C22026;color:#FFFFFF;font-weight:800;font-size:11px;padding:7px 10px;border-radius:8px;text-decoration:none;">
            Get Direction (Google Maps)
          </a>
        </div>
      `);
    });

    if (customerLocation && !didFitWithCustomerRef.current && bounds.length >= 2) {
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
      didFitWithCustomerRef.current = true;
      didInitialFitRef.current = true;
    } else if (!didInitialFitRef.current && bounds.length > 0) {
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 14 });
      didInitialFitRef.current = true;
    }
  }, [carts, customerLocation, selectedCartId, nearestCartId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.setView([focusTarget.lat, focusTarget.lng], 16, { animate: true });
  }, [focusTarget]);

  return (
    <div
      ref={mapContainerRef}
      className="w-full h-[380px] sm:h-[440px] lg:h-[520px] rounded-2xl border-2 border-[#163F5B] overflow-hidden z-0"
    />
  );
}
