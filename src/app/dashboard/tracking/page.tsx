import { AppShell } from "@/components/AppShell";
import { TrackingClient } from "@/components/tracking/TrackingClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function TrackingPage() {
  const session = await requirePagePermission([
    PERMISSIONS.TRACKING_VIEW,
    PERMISSIONS.DASHBOARD_VIEW,
  ]);

  return (
    <AppShell
      user={session}
      title="Live Tracking Pergerakan Gerobak"
      subtitle="Pantau posisi tiap akun & ID Gerobak secara real-time, jejak rute harian, serta titik penjualan."
    >
      <TrackingClient />
    </AppShell>
  );
}
