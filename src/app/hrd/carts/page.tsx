import { AppShell } from "@/components/AppShell";
import { HrdCartsClient } from "@/components/hrd/HrdCartsClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function HrdCartsPage() {
  const session = await requirePagePermission([
    PERMISSIONS.CARTS_MANAGE,
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);

  return (
    <AppShell
      user={session}
      title="Master Unit Gerobak (ID Gerobak)"
      subtitle="Kelola nomor identitas gerobak kopi keliling dan ID perangkat GPS hybrid."
    >
      <HrdCartsClient />
    </AppShell>
  );
}
