import { NextResponse } from "next/server";
import { getPublicActiveCarts } from "@/lib/public-carts";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const carts = await getPublicActiveCarts();
    return NextResponse.json(
      {
        carts,
        updatedAt: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/public/carts error:", err);
    return NextResponse.json(
      { error: "Gagal memuat posisi gerobak JOZO." },
      { status: 500 }
    );
  }
}
