import { AppShell } from "@/components/AppShell";
import { ProfitAnalyticsClient } from "@/components/finance/ProfitAnalyticsClient";
import { PERMISSIONS } from "@/lib/permissions";
import { getProfitAnalyticsData } from "@/lib/profit";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function ProfitAnalyticsPage() {
  const [session, initialData] = await Promise.all([
    requirePagePermission(PERMISSIONS.PROFIT_MANAGE),
    getProfitAnalyticsData({ mode: "7d" }),
  ]);

  return (
    <AppShell
      user={session}
      title="HPP Produk & Analisa Profit — Owner"
      subtitle="Atur rincian item biaya HPP setiap menu dan pantau Gross Profit (Omzet − HPP) per minggu, per bulan, atau rentang tanggal pilihan."
    >
      <ProfitAnalyticsClient initialData={initialData} />
    </AppShell>
  );
}
