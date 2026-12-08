import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { generateProfitExcelWorkbook } from "@/lib/profit-excel";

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
    const { buffer, filename } = await generateProfitExcelWorkbook({
      mode,
      month,
      from,
      to,
      actorName: auth.session.fullName,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/profit/export error:", err);
    return NextResponse.json(
      { error: "Gagal membuat dokumen Excel laporan profit." },
      { status: 500 }
    );
  }
}
