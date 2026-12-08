"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Coffee,
  CreditCard,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Truck,
  Users,
  Warehouse,
  X,
} from "lucide-react";
import { JozoLogo } from "./JozoLogo";
import { LogoutConfirmModal } from "./LogoutConfirmModal";
import { PERMISSIONS } from "@/lib/permissions";

export interface ShellUser {
  userId: string;
  username: string;
  fullName: string;
  role: {
    code: string;
    name: string;
    permissions: string[];
  };
}

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Sales Performance",
    shortLabel: "Sales",
    icon: BarChart3,
    permission: PERMISSIONS.DASHBOARD_VIEW,
  },
  {
    href: "/dashboard/tracking",
    label: "Tracking Gerobak",
    shortLabel: "Tracking",
    icon: MapPin,
    permission: PERMISSIONS.TRACKING_VIEW,
  },
  {
    href: "/pos",
    label: "POS Kasir Driver",
    shortLabel: "POS",
    icon: ShoppingBag,
    permission: PERMISSIONS.POS_ACCESS,
  },
  {
    href: "/hrd/drivers",
    label: "HRD: Akun & Driver",
    shortLabel: "HRD",
    icon: Users,
    permission: PERMISSIONS.HRD_MANAGE,
  },
  {
    href: "/hrd/roles",
    label: "Manajemen Role",
    shortLabel: "Role",
    icon: ShieldCheck,
    permission: PERMISSIONS.ROLES_MANAGE,
  },
  {
    href: "/hrd/carts",
    label: "Master ID Gerobak",
    shortLabel: "Gerobak",
    icon: Truck,
    permission: PERMISSIONS.CARTS_MANAGE,
  },
  {
    href: "/finance/qris",
    label: "QRIS 1-to-1 & Rekon",
    shortLabel: "QRIS",
    icon: QrCode,
    permission: PERMISSIONS.QRIS_MANAGE,
  },
  {
    href: "/finance/profit",
    label: "HPP & Analisa Profit",
    shortLabel: "Profit",
    icon: TrendingUp,
    permission: PERMISSIONS.PROFIT_MANAGE,
  },
  {
    href: "/admin/products",
    label: "Menu & Harga Kopi",
    shortLabel: "Menu",
    icon: Coffee,
    permission: PERMISSIONS.PRODUCTS_MANAGE,
  },
  {
    href: "/admin/stock",
    label: "Stok Harian Gerobak",
    shortLabel: "Stok",
    icon: PackageCheck,
    permission: PERMISSIONS.STOCK_MANAGE,
  },
  {
    href: "/admin/inventory",
    label: "Gudang, Supplier & Aset",
    shortLabel: "Gudang",
    icon: Warehouse,
    permission: PERMISSIONS.INVENTORY_MANAGE,
  },
];

function isNavActive(pathname: string, href: string): boolean {
  return href === "/dashboard"
    ? pathname === "/dashboard"
    : pathname.startsWith(href);
}

export function AppShell({
  user,
  title,
  subtitle,
  children,
}: {
  user: ShellUser;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Measure floating bottom bar width so the SVG notch & dot align cleanly
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const [barWidth, setBarWidth] = useState(0);

  useEffect(() => {
    const el = bottomBarRef.current;
    if (!el) return;
    const update = () => setBarWidth(el.getBoundingClientRect().width);
    update();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const visibleItems = useMemo(() => {
    const base = NAV_ITEMS.filter(
      (item) =>
        user.role.code === "SUPER_ADMIN" ||
        !item.permission ||
        user.role.permissions.includes(item.permission)
    );
    if (
      user.role.code !== "SUPER_ADMIN" &&
      user.role.permissions.includes(PERMISSIONS.FINANCE_VIEW) &&
      !base.some((i) => i.href === "/finance/qris")
    ) {
      const qrisItem = NAV_ITEMS.find((i) => i.href === "/finance/qris");
      if (qrisItem) base.push(qrisItem);
    }
    return base;
  }, [user.role.code, user.role.permissions]);

  // Show up to 5 items in the floating bottom bar; keep current route visible in slot 5 if needed
  const bottomItems = useMemo(() => {
    if (visibleItems.length <= 5) return visibleItems;
    const topFive = visibleItems.slice(0, 5);
    if (topFive.some((i) => isNavActive(pathname, i.href))) {
      return topFive;
    }
    const activeExtra = visibleItems.find((i) => isNavActive(pathname, i.href));
    if (activeExtra) {
      return [...visibleItems.slice(0, 4), activeExtra];
    }
    return topFive;
  }, [visibleItems, pathname]);

  const activeBottomIdx = useMemo(
    () => bottomItems.findIndex((i) => isNavActive(pathname, i.href)),
    [bottomItems, pathname]
  );

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  // SVG path geometry for floating rounded bar with top concave notch + indicator dot
  const svgGeometry = useMemo(() => {
    if (barWidth <= 0 || bottomItems.length === 0) return null;
    const w = barWidth;
    const topY = 12;
    const bottomY = 76;
    const r = 26;

    if (activeBottomIdx < 0) {
      const flatPath = [
        `M ${r},${topY}`,
        `L ${w - r},${topY}`,
        `A ${r},${r} 0 0 1 ${w},${topY + r}`,
        `L ${w},${bottomY - r}`,
        `A ${r},${r} 0 0 1 ${w - r},${bottomY}`,
        `L ${r},${bottomY}`,
        `A ${r},${r} 0 0 1 0,${bottomY - r}`,
        `L 0,${topY + r}`,
        `A ${r},${r} 0 0 1 ${r},${topY}`,
        "Z",
      ].join(" ");
      return { w, path: flatPath, dotX: null as number | null };
    }

    const slotW = w / bottomItems.length;
    const rawCx = (activeBottomIdx + 0.5) * slotW;
    const notchHalf = 26;
    const cx = Math.max(r + notchHalf, Math.min(w - r - notchHalf, rawCx));
    const dipY = topY + 13;

    const notchedPath = [
      `M ${r},${topY}`,
      `L ${cx - notchHalf},${topY}`,
      `C ${cx - 15},${topY} ${cx - 13},${dipY} ${cx},${dipY}`,
      `C ${cx + 13},${dipY} ${cx + 15},${topY} ${cx + notchHalf},${topY}`,
      `L ${w - r},${topY}`,
      `A ${r},${r} 0 0 1 ${w},${topY + r}`,
      `L ${w},${bottomY - r}`,
      `A ${r},${r} 0 0 1 ${w - r},${bottomY}`,
      `L ${r},${bottomY}`,
      `A ${r},${r} 0 0 1 0,${bottomY - r}`,
      `L 0,${topY + r}`,
      `A ${r},${r} 0 0 1 ${r},${topY}`,
      "Z",
    ].join(" ");

    return { w, path: notchedPath, dotX: cx };
  }, [barWidth, bottomItems.length, activeBottomIdx]);

  return (
    <div className="min-h-screen bg-white text-[#0F293A] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-68 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r-2 border-[#163F5B]">
        <div className="p-5 border-b border-slate-200">
          <JozoLogo size="md" />
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(pathname, item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? "bg-[#163F5B] text-white shadow-sm"
                    : "text-[#0F293A] hover:bg-[#F7F4ED] hover:text-[#163F5B]"
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    active ? "text-white" : "text-[#163F5B]"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 bg-[#F8FAFC]">
          <div className="mb-3">
            <p className="text-sm font-bold text-[#163F5B] truncate">
              {user.fullName}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="inline-block px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#C22026]/10 text-[#C22026]">
                {user.role.name}
              </span>
            </div>
          </div>
          <button
            onClick={() => setLogoutModalOpen(true)}
            disabled={loggingOut}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border-2 border-[#163F5B] bg-white text-[#163F5B] font-bold text-sm hover:bg-[#163F5B] hover:text-white active:scale-[0.98] transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Top Header — Hamburger on the LEFT matching left drawer */}
      <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b-2 border-[#163F5B] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Buka menu navigasi"
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl border-2 border-[#163F5B] bg-white text-[#163F5B] shadow-[2px_2px_0px_0px_#163F5B] active:scale-95 transition-transform cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <JozoLogo size="sm" />
        </div>

        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#F7F4ED] text-[#163F5B] border border-[#163F5B]/20 shrink-0">
          {user.role.code}
        </span>
      </header>

      {/* Mobile/Tablet Left Slide-over Drawer */}
      <div
        className={`lg:hidden fixed inset-0 z-50 transition-opacity duration-200 ${
          mobileMenuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <div
          className="fixed inset-0 bg-[#0F293A]/45 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        />
        <div
          className={`relative w-80 max-w-[85vw] bg-white h-full border-r-2 border-[#163F5B] shadow-2xl flex flex-col z-10 transition-transform duration-250 ease-out ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <JozoLogo size="sm" />
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu navigasi"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-200 text-[#163F5B] active:scale-95 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(pathname, item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`min-h-[48px] flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all ${
                    active
                      ? "bg-[#163F5B] text-white"
                      : "text-[#0F293A] hover:bg-[#F7F4ED]"
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="p-4 border-t border-slate-200 bg-[#F8FAFC]">
            <p className="text-sm font-bold text-[#163F5B]">{user.fullName}</p>
            <p className="text-xs font-semibold text-[#C22026] mb-3">
              {user.role.name}
            </p>
            <button
              onClick={() => setLogoutModalOpen(true)}
              disabled={loggingOut}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#C22026] text-white font-bold text-sm active:scale-[0.98] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{loggingOut ? "Keluar..." : "Keluar Akun"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-68 flex flex-col min-h-screen bg-white">
        <div className="border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#163F5B] tracking-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs font-semibold text-[#64748B]">
              <CreditCard className="w-4 h-4 text-[#C22026]" />
              <span>Sistem Operasional Kopi Keliling • JOZO</span>
            </div>
          </div>
        </div>

        <main className="flex-1 bg-white px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-8">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>

      {/* Floating Rounded Bottom Menu Bar with Shadow & Active Notch + Dot */}
      {bottomItems.length > 1 && (
        <div className="lg:hidden fixed bottom-3 inset-x-3.5 z-30 pointer-events-none flex justify-center">
          <div
            ref={bottomBarRef}
            className="relative w-full max-w-md h-[78px] pointer-events-auto"
          >
            {svgGeometry ? (
              <svg
                width={svgGeometry.w}
                height={78}
                viewBox={`0 0 ${svgGeometry.w} 78`}
                className="absolute inset-0 w-full h-full pointer-events-none drop-shadow-[0_12px_24px_rgba(15,41,58,0.20)]"
              >
                <path
                  d={svgGeometry.path}
                  fill="#FFFFFF"
                  stroke="rgba(22, 63, 91, 0.16)"
                  strokeWidth={1.5}
                />
                {svgGeometry.dotX !== null && (
                  <circle
                    cx={svgGeometry.dotX}
                    cy={11}
                    r={5}
                    fill="#C22026"
                  />
                )}
              </svg>
            ) : (
              <div className="absolute inset-x-0 top-3 bottom-0.5 rounded-[26px] bg-white border border-[#163F5B]/15 shadow-[0_12px_28px_rgba(15,41,58,0.20)]" />
            )}

            <nav
              aria-label="Menu bawah cepat"
              className="relative z-10 pt-3 h-full grid items-center"
              style={{
                gridTemplateColumns: `repeat(${bottomItems.length}, minmax(0, 1fr))`,
              }}
            >
              {bottomItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(pathname, item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`h-full flex flex-col items-center justify-center gap-1 px-1 select-none transition-colors ${
                      active
                        ? "text-[#C22026]"
                        : "text-[#475569] hover:text-[#163F5B]"
                    }`}
                  >
                    <Icon
                      className={`w-[22px] h-[22px] transition-transform duration-200 ${
                        active ? "-translate-y-0.5 stroke-[2.4]" : "stroke-[2]"
                      }`}
                    />
                    <span
                      className={`text-[11px] leading-none truncate max-w-[68px] ${
                        active ? "font-extrabold" : "font-semibold"
                      }`}
                    >
                      {item.shortLabel}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      <LogoutConfirmModal
        open={logoutModalOpen}
        loading={loggingOut}
        userName={user.fullName}
        onCancel={() => setLogoutModalOpen(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}
