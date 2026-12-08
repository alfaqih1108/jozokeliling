import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/api-auth";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { computeDashboardSummary } from "@/lib/dashboard-summary";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePermission([
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.FINANCE_VIEW,
  ]);
  if (auth.error) return auth.error;

  const canViewProfit =
    auth.session.role.code === "SUPER_ADMIN" ||
    hasPermission(auth.session.role.permissions, PERMISSIONS.PROFIT_MANAGE);

  const { searchParams } = new URL(request.url);
  const range = searchParams.get("range") || "7d";
  const summary = await computeDashboardSummary(range, {
    includeProfit: canViewProfit,
  });
  return NextResponse.json(summary);
}
