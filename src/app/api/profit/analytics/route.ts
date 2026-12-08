import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getProfitAnalyticsData } from "@/lib/profit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePermission(PERMISSIONS.PROFIT_MANAGE);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");
  const month = searchParams.get("month");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  try {
    const data = await getProfitAnalyticsData({ mode, month, from, to });
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/profit/analytics error:", err);
    return NextResponse.json(
      { error: "Gagal memuat analisa HPP dan profit." },
      { status: 500 }
    );
  }
}
