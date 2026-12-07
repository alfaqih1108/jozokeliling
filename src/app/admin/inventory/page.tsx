import { AppShell } from "@/components/AppShell";
import { WarehouseInventoryClient } from "@/components/admin/WarehouseInventoryClient";
import { getInventoryDashboardData } from "@/lib/inventory";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function WarehouseInventoryPage() {
  const [session, initialData] = await Promise.all([
    requirePagePermission(PERMISSIONS.INVENTORY_MANAGE),
    getInventoryDashboardData({ movementLimit: 120 }),
  ]);

  return (
    <AppShell
      user={session}
      title="Gudang Pusat, PO Supplier & Aset — Owner"
      subtitle="Kelola pengadaan bahan baku besar (kopi, susu, kemasan), peralatan/aset, kontrol Expired Date (FEFO), riwayat pengambilan, & estimasi habis otomatis."
    >
      <WarehouseInventoryClient initialData={initialData} />
    </AppShell>
  );
}
