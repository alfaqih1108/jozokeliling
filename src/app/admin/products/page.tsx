import { AppShell } from "@/components/AppShell";
import { ProductsClient } from "@/components/admin/ProductsClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage() {
  const session = await requirePagePermission(PERMISSIONS.PRODUCTS_MANAGE);

  return (
    <AppShell
      user={session}
      title="Manajemen Menu, Gambar & Harga Kopi"
      subtitle="Foto dan harga di sini akan langsung tampil pada aplikasi pemesanan Penjual/Driver."
    >
      <ProductsClient />
    </AppShell>
  );
}
