import { AppShell } from "@/components/AppShell";
import { HrdDriversClient } from "@/components/hrd/HrdDriversClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function HrdDriversPage() {
  const session = await requirePagePermission([
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);

  return (
    <AppShell
      user={session}
      title="Portal HRD — Manajemen Akun & Driver"
      subtitle="Onboarding karyawan/driver dengan ID Gerobak, Auto-Generate ID Driver, serta kontrol status akun."
    >
      <HrdDriversClient currentRoleCode={session.role.code} />
    </AppShell>
  );
}
