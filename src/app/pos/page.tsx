import { DriverPosClient } from "@/components/pos/DriverPosClient";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePagePermission } from "@/lib/server-guards";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const session = await requirePagePermission(PERMISSIONS.POS_ACCESS);
  return <DriverPosClient session={session} />;
}
