"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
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
  Coffee,
  MapPin,
  QrCode,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";
import { formatRupiah, formatTimeId } from "@/lib/format";

interface DashboardSummary {
  periodDays: number;
  kpis: {
    totalRevenue: number;
    totalOrders: number;
    totalCups: number;
    averageOrderValue: number;
    qrisRevenue: number;
    cashRevenue: number;
    qrisCount: number;
    cashCount: number;
    activeDriversCount: number;
    totalDriversCount: number;
    profitSummary?: {
      totalHpp: number;
      grossProfit: number;
      marginPercent: number;
    } | null;
  };
  dailyTrend: { date: string; qris: number; cash: number; total: number; orders: number }[];
  peakHours: { hour: string; revenue: number; orders: number }[];
  leaderboard: {
    driverProfileId: string;
    driverCode: string;
    fullName: string;
    cartCode: string;
    qrisLabel: string;
    qrisMerchant: string;
    dailyTarget: number;
    periodTarget: number;
    isShiftOpen: boolean;
    qrisRevenue: number;
    cashRevenue: number;
    totalRevenue: number;
    todayRevenue: number;
    orderCount: number;
    cupCount: number;
  }[];
  topProducts: { name: string; qty: number; revenue: number }[];
  recentOrders: {
    id: string;
    orderNumber: string;
    createdAt: string;
    totalAmount: number;
    paymentMethod: string;
    driverName: string;
    driverCode: string;
    cartCode: string;
    qrisLabel: string;
    itemsSummary: string;
  }[];
}

export function SalesDashboardClient({
  initialData = null,
}: {
  initialData?: DashboardSummary | null;
} = {}) {
  const [range, setRange] = useState<"today" | "7d" | "30d">("7d");
  const [data, setData] = useState<DashboardSummary | null>(initialData);
  const [loading, setLoading] = useState(!initialData);
  const skipFirstFetchRef = useRef(Boolean(initialData));

  const fetchSummaryData = useCallback(async () => {
    const res = await fetch(`/api/dashboard/summary?range=${range}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as DashboardSummary;
  }, [range]);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const summary = await fetchSummaryData();
      if (summary) setData(summary);
    } finally {
      setLoading(false);
    }
  }, [fetchSummaryData]);

  useEffect(() => {
    if (skipFirstFetchRef.current && range === "7d") {
      skipFirstFetchRef.current = false;
      return;
    }
    skipFirstFetchRef.current = false;
    let active = true;
    setLoading(true);
    fetchSummaryData()
      .then((summary) => {
        if (active && summary) setData(summary);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchSummaryData, range]);

  const kpis = data?.kpis;
  const qrisPct =
    kpis && kpis.totalRevenue > 0
      ? Math.round((kpis.qrisRevenue / kpis.totalRevenue) * 100)
      : 0;
  const cashPct = kpis && kpis.totalRevenue > 0 ? 100 - qrisPct : 0;

  return (
    <div className="space-y-6">
      {/* Range Filter & Quick Links */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border-2 border-[#163F5B] p-1 bg-white w-fit">
          {(
            [
              { key: "today", label: "Hari Ini" },
              { key: "7d", label: "7 Hari" },
              { key: "30d", label: "30 Hari" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              onClick={() => setRange(item.key)}
              className={`min-h-[40px] px-4 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                range === item.key
                  ? "bg-[#163F5B] text-white"
                  : "text-[#163F5B] hover:bg-[#F7F4ED]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <Link
            href="/dashboard/tracking"
            className="min-h-[44px] px-4 rounded-xl border-2 border-[#163F5B] bg-[#F7F4ED] text-[#163F5B] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <MapPin className="w-4 h-4 text-[#C22026]" />
            <span>Peta Live Gerobak</span>
          </Link>
          <button
            onClick={loadSummary}
            disabled={loading}
            className="min-h-[44px] px-4 rounded-xl bg-[#163F5B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border-2 border-[#163F5B] bg-white p-4 shadow-[4px_4px_0px_0px_#163F5B]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase text-[#64748B]">
              Total Omzet
            </span>
            <TrendingUp className="w-5 h-5 text-[#C22026]" />
          </div>
          <p className="text-2xl font-extrabold text-[#163F5B] mt-2">
            {kpis ? formatRupiah(kpis.totalRevenue) : "-"}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            Rata-rata order:{" "}
            <strong className="text-[#0F293A]">
              {kpis ? formatRupiah(kpis.averageOrderValue) : "-"}
            </strong>
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#163F5B]/25 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase text-[#64748B]">
              Pembayaran QRIS
            </span>
            <QrCode className="w-5 h-5 text-[#163F5B]" />
          </div>
          <p className="text-2xl font-extrabold text-[#C22026] mt-2">
            {kpis ? formatRupiah(kpis.qrisRevenue) : "-"}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            <strong>{qrisPct}%</strong> dari omzet ({kpis?.qrisCount ?? 0} trx)
          </p>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#64748B]">
              Tunai ({kpis?.cashCount ?? 0} trx • {cashPct}%)
            </span>
            <span className="font-extrabold text-[#163F5B]">
              {kpis ? formatRupiah(kpis.cashRevenue) : "-"}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border-2 border-[#163F5B]/25 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase text-[#64748B]">
              Volume Penjualan
            </span>
            <ShoppingBag className="w-5 h-5 text-[#163F5B]" />
          </div>
          <p className="text-2xl font-extrabold text-[#163F5B] mt-2">
            {kpis?.totalCups ?? 0} Item
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            Dari <strong>{kpis?.totalOrders ?? 0}</strong> transaksi selesai
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#163F5B]/25 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase text-[#64748B]">
              Armada Shift Aktif
            </span>
            <Users className="w-5 h-5 text-[#C22026]" />
          </div>
          <p className="text-2xl font-extrabold text-[#163F5B] mt-2">
            {kpis?.activeDriversCount ?? 0} / {kpis?.totalDriversCount ?? 0}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            Driver sedang beroperasi di lapangan
          </p>
        </div>
      </div>

      {/* Protected Gross Profit Strip (Owner / Authorized Role Only) */}
      {kpis?.profitSummary ? (
        <div className="rounded-2xl border-2 border-emerald-700/30 bg-gradient-to-r from-emerald-50/90 via-white to-[#F7F4ED] p-4 sm:px-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                Estimasi Gross Profit (Omzet − HPP Produk)
              </span>
              <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                Margin {kpis.profitSummary.marginPercent}%
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-2xl font-extrabold text-emerald-800">
                {formatRupiah(kpis.profitSummary.grossProfit)}
              </span>
              <span className="text-xs text-[#64748B]">
                Omzet{" "}
                <strong className="text-[#163F5B]">
                  {formatRupiah(kpis.totalRevenue)}
                </strong>{" "}
                − Total HPP{" "}
                <strong className="text-[#C22026]">
                  {formatRupiah(kpis.profitSummary.totalHpp)}
                </strong>
              </span>
            </div>
          </div>

          <Link
            href="/finance/profit"
            className="min-h-[40px] px-4 rounded-xl bg-[#163F5B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:bg-[#113147] transition w-fit"
          >
            <TrendingUp className="w-4 h-4" />
            <span>Rincian HPP & Analisa Profit</span>
          </Link>
        </div>
      ) : null}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#163F5B] mb-4">
            Tren Penjualan Harian (QRIS vs Tunai)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.dailyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#163F5B" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value) => formatRupiah(Number(value))}
                />
                <Legend />
                <Bar dataKey="qris" name="QRIS" stackId="a" fill="#163F5B" radius={[0, 0, 0, 0]} />
                <Bar dataKey="cash" name="Tunai" stackId="a" fill="#C22026" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#163F5B] mb-4">
            Jam Ramai Transaksi (Peak Hours WIB)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.peakHours || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="hour" tick={{ fontSize: 10, fill: "#163F5B" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                <Tooltip />
                <Bar dataKey="orders" name="Transaksi" fill="#C22026" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Driver Leaderboard (with 1 Driver = 1 QRIS & Cart ID) */}
      <div className="rounded-2xl border-2 border-[#163F5B] bg-white overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#163F5B]">
              Performa Penjualan per Driver & QRIS Unik
            </h2>
            <p className="text-xs text-[#64748B]">
              Pemantauan omzet QRIS masing-masing driver, ID Gerobak, dan pencapaian target.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-extrabold uppercase text-[#163F5B]">
                <th className="py-3 px-4">Driver</th>
                <th className="py-3 px-4">Gerobak & QRIS</th>
                <th className="py-3 px-4">Status Shift</th>
                <th className="py-3 px-4 text-right">Omzet QRIS</th>
                <th className="py-3 px-4 text-right">Tunai</th>
                <th className="py-3 px-4 text-right">Total Omzet</th>
                <th className="py-3 px-4">
                  {range === "today"
                    ? "Target Harian"
                    : range === "30d"
                    ? "Target 30 Hari"
                    : "Target 7 Hari"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {(data?.leaderboard || []).map((drv) => {
                const targetDenom = Math.max(
                  1,
                  drv.periodTarget || drv.dailyTarget
                );
                const rawPct = Math.round((drv.totalRevenue / targetDenom) * 100);
                const barWidth = Math.min(100, rawPct);
                const todayPct = Math.round(
                  (drv.todayRevenue / Math.max(1, drv.dailyTarget)) * 100
                );
                return (
                  <tr key={drv.driverProfileId} className="hover:bg-[#F7F4ED]/50">
                    <td className="py-3.5 px-4">
                      <p className="font-extrabold text-[#163F5B]">{drv.fullName}</p>
                      <p className="text-xs font-mono text-[#64748B]">
                        {drv.driverCode} • {drv.cupCount} cup ({drv.orderCount} trx)
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F7F4ED] text-[#163F5B] text-xs font-bold mr-1.5">
                        <Truck className="w-3 h-3" /> {drv.cartCode}
                      </span>
                      <span className="inline-block px-2 py-0.5 rounded-md bg-[#163F5B]/10 text-[#163F5B] font-mono text-xs font-bold">
                        {drv.qrisLabel}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                          drv.isShiftOpen
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {drv.isShiftOpen ? "SHIFT AKTIF" : "OFFLINE"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-[#163F5B]">
                      {formatRupiah(drv.qrisRevenue)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-[#64748B]">
                      {formatRupiah(drv.cashRevenue)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-extrabold text-[#C22026]">
                      {formatRupiah(drv.totalRevenue)}
                    </td>
                    <td className="py-3.5 px-4 min-w-[185px]">
                      <div className="flex justify-between text-[11px] font-bold mb-1">
                        <span>{rawPct}%</span>
                        <span className="text-[#64748B]">
                          {formatRupiah(drv.periodTarget || drv.dailyTarget)}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-[#C22026] rounded-full"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      {range !== "today" && (
                        <p className="text-[10px] text-[#64748B] mt-1">
                          Hari ini:{" "}
                          <strong className="text-[#163F5B]">
                            {formatRupiah(drv.todayRevenue)}
                          </strong>{" "}
                          / {formatRupiah(drv.dailyTarget)} ({todayPct}%)
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Grid: Top Menu & Live Order Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-4">
            <Coffee className="w-5 h-5 text-[#C22026]" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#163F5B]">
              Menu Terlaris
            </h2>
          </div>
          <div className="space-y-2.5">
            {(data?.topProducts || []).map((prod, idx) => (
              <div
                key={prod.name}
                className="flex items-center justify-between p-2.5 rounded-xl bg-[#F8FAFC] border border-slate-100"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-[#163F5B] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-sm text-[#163F5B] truncate">
                    {prod.name}
                  </span>
                </div>
                <div className="text-right shrink-0 ml-2">
                  <p className="text-xs font-extrabold text-[#C22026]">
                    {prod.qty} terjual
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {formatRupiah(prod.revenue)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border-2 border-[#163F5B]/20 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#163F5B] mb-4">
            Transaksi Terbaru Masuk
          </h2>
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {(data?.recentOrders || []).map((ord) => (
              <div
                key={ord.id}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white"
              >
                <div className="min-w-0 pr-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-[#163F5B]">
                      {ord.orderNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#F7F4ED] text-[#163F5B] text-[10px] font-bold">
                      {ord.driverName} • {ord.cartCode}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] truncate mt-0.5">
                    {ord.itemsSummary}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-extrabold text-[#C22026]">
                    {formatRupiah(ord.totalAmount)}
                  </p>
                  <p className="text-[11px] font-bold text-[#64748B]">
                    {ord.paymentMethod} • {formatTimeId(ord.createdAt)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
