import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

/**
 * Web GPS Ping endpoint called by active Driver POS sessions.
 */
export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  const cartId = auth.session.driverProfile?.cart?.id;
  if (!cartId) {
    return NextResponse.json(
      { error: "Akun driver belum ditautkan ke ID Gerobak." },
      { status: 400 }
    );
  }

  const openShift = await prisma.shift.findFirst({
    where: { driverUserId: auth.session.userId, status: "OPEN" },
  });

  if (!openShift) {
    return NextResponse.json(
      { error: "GPS tracking hanya aktif saat shift berstatus OPEN." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);

    if (
      Number.isNaN(latitude) ||
      Number.isNaN(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return NextResponse.json(
        { error: "Koordinat GPS tidak valid." },
        { status: 400 }
      );
    }

    const log = await prisma.locationLog.create({
      data: {
        userId: auth.session.userId,
        cartId,
        shiftId: openShift.id,
        source: "WEB_POS",
        latitude,
        longitude,
        accuracyMeters:
          typeof body.accuracyMeters === "number" ? body.accuracyMeters : null,
        speedMps: typeof body.speedMps === "number" ? body.speedMps : null,
      },
    });

    return NextResponse.json({ ok: true, id: log.id, recordedAt: log.recordedAt });
  } catch (err) {
    console.error("GPS ping error:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan posisi GPS." },
      { status: 500 }
    );
  }
}
