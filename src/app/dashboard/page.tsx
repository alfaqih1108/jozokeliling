import { AppShell } from "@/components/AppShell";
import { SalesDashboardClient } from "@/components/dashboard/SalesDashboardClient";
import { computeDashboardSummary } from "@/lib/dashboard-summary";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requirePagePermission(PERMISSIONS.DASHBOARD_VIEW);
  const canViewProfit =
    session.role.code === "SUPER_ADMIN" ||
    hasPermission(session.role.permissions, PERMISSIONS.PROFIT_MANAGE);

  const initialData = await computeDashboardSummary("7d", {
    includeProfit: canViewProfit,
  });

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
