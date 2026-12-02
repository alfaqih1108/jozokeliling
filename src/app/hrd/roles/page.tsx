import { AppShell } from "@/components/AppShell";
import { HrdRolesClient } from "@/components/hrd/HrdRolesClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function HrdRolesPage() {
  const session = await requirePagePermission([
    PERMISSIONS.ROLES_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);

  return (
    <AppShell
      user={session}
      title="Manajemen Role & Struktur Identitas"
      subtitle="Buat role operasional sesuai kebutuhan bisnis beserta field data identitas wajib."
    >
      <HrdRolesClient />
    </AppShell>
  );
}
