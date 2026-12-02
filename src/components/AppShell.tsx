"use client";

import React, { useState } from "react";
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
  Truck,
  Users,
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
];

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

  const visibleItems = NAV_ITEMS.filter(
    (item) =>
      user.role.code === "SUPER_ADMIN" ||
      !item.permission ||
      user.role.permissions.includes(item.permission)
  );

  // Finance users who only have FINANCE_VIEW should still see QRIS/Rekon
  if (
    user.role.code !== "SUPER_ADMIN" &&
    user.role.permissions.includes(PERMISSIONS.FINANCE_VIEW) &&
    !visibleItems.some((i) => i.href === "/finance/qris")
  ) {
    const qrisItem = NAV_ITEMS.find((i) => i.href === "/finance/qris");
    if (qrisItem) visibleItems.push(qrisItem);
  }

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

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
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);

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

      {/* Mobile & Tablet Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b-2 border-[#163F5B] px-4 py-3 flex items-center justify-between">
        <JozoLogo size="sm" />
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#F7F4ED] text-[#163F5B] border border-[#163F5B]/20">
            {user.role.code}
          </span>
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Buka menu navigasi"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border-2 border-[#163F5B] bg-white text-[#163F5B] active:scale-95 transition-transform"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile/Tablet Slide-over Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#0F293A]/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-80 max-w-[85vw] bg-white h-full border-r-2 border-[#163F5B] flex flex-col z-10">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <JozoLogo size="sm" />
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-[#163F5B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname.startsWith(item.href);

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
                className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#C22026] text-white font-bold text-sm active:scale-[0.98]"
              >
                <LogOut className="w-4 h-4" />
                <span>{loggingOut ? "Keluar..." : "Keluar Akun"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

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

        <main className="flex-1 bg-white px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-8">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>

      {/* Bottom Quick Nav for Mobile & Tablet */}
      {visibleItems.length > 1 && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t-2 border-[#163F5B] px-2 py-1.5 flex items-center justify-around">
          {visibleItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`min-h-[48px] min-w-[64px] flex flex-col items-center justify-center rounded-xl px-2 py-1 text-[11px] font-bold transition-all ${
                  active ? "text-[#C22026] bg-[#F7F4ED]" : "text-[#163F5B]"
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" />
                <span className="truncate max-w-[70px]">{item.shortLabel}</span>
              </Link>
            );
          })}
        </nav>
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
