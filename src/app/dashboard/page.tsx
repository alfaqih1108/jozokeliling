import { AppShell } from "@/components/AppShell";
import { SalesDashboardClient } from "@/components/dashboard/SalesDashboardClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requirePagePermission(PERMISSIONS.DASHBOARD_VIEW);

  return (
    <AppShell
      user={session}
      title="Dashboard Sales Performance — Owner"
      subtitle="Pantau perkembangan omzet real-time, performa tiap driver & QRIS, serta jam ramai penjualan."
    >
      <SalesDashboardClient />
    </AppShell>
  );
}
