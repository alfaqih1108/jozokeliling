import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission([
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const profiles = await prisma.driverProfile.findMany({
    select: { driverCode: true },
  });

  let maxNum = 0;
  for (const p of profiles) {
    const match = p.driverCode.match(/(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  const nextDriverCode = `JLG-DRV-${String(maxNum + 1).padStart(3, "0")}`;
  return NextResponse.json({ driverCode: nextDriverCode });
}
