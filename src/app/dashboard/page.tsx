import { AppShell } from "@/components/AppShell";
import { SalesDashboardClient } from "@/components/dashboard/SalesDashboardClient";
import { computeDashboardSummary } from "@/lib/dashboard-summary";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [session, initialData] = await Promise.all([
    requirePagePermission(PERMISSIONS.DASHBOARD_VIEW),
    computeDashboardSummary("7d"),
  ]);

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
