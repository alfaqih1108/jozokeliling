import { AppShell } from "@/components/AppShell";
import { StockAllocationClient } from "@/components/admin/StockAllocationClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";
import { getStockBundleData } from "@/lib/stock-query";

export const dynamic = "force-dynamic";

export default async function AdminStockPage() {
  const [session, initialBundle] = await Promise.all([
    requirePagePermission([
      PERMISSIONS.STOCK_MANAGE,
      PERMISSIONS.DASHBOARD_VIEW,
    ]),
    getStockBundleData({ isManager: true }),
  ]);

  return (
    <AppShell
      user={session}
      title="Stok Harian per Gerobak (Kitchen & Owner)"
      subtitle="Atur kuota awal tiap menu dan varian per gerobak; penjualan driver otomatis mengurangi sisa stok."
    >
      <StockAllocationClient initialBundle={initialBundle} />
    </AppShell>
  );
}
