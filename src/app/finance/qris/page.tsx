import { AppShell } from "@/components/AppShell";
import { QrisManagerClient } from "@/components/finance/QrisManagerClient";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function FinanceQrisPage() {
  const session = await requirePagePermission([
    PERMISSIONS.QRIS_MANAGE,
    PERMISSIONS.FINANCE_VIEW,
  ]);

  const canEdit =
    session.role.code === "SUPER_ADMIN" ||
    hasPermission(session.role.permissions, PERMISSIONS.QRIS_MANAGE);

  return (
    <AppShell
      user={session}
      title="Manajemen 1 Driver = 1 QRIS & Rekonsiliasi"
      subtitle="Kelola QRIS unik setiap driver dan pantau settlement harian per QRIS."
    >
      <QrisManagerClient canEdit={canEdit} />
    </AppShell>
  );
}
