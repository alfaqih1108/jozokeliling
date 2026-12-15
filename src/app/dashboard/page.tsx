import { AppShell } from "@/components/AppShell";
import { SalesDashboardClient } from "@/components/dashboard/SalesDashboardClient";
import { computeDashboardSummary } from "@/lib/dashboard-summary";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [session, rawData] = await Promise.all([
    requirePagePermission(PERMISSIONS.DASHBOARD_VIEW),
    computeDashboardSummary("7d", { includeProfit: true }),
  ]);

  const canViewProfit =
    session.role.code === "SUPER_ADMIN" ||
    hasPermission(session.role.permissions, PERMISSIONS.PROFIT_MANAGE);

  const initialData = canViewProfit
    ? rawData
    : {
        ...rawData,
        kpis: {
          ...rawData.kpis,
          profitSummary: null,
        },
      };

  return (
    <AppShell
      user={session}
      title="Dashboard Sales Performance — Owner"
      subtitle="Pantau perkembangan omzet real-time, performa tiap driver & QRIS, serta jam ramai penjualan."
    >
      <SalesDashboardClient initialData={initialData} />
    </AppShell>
  );
}
