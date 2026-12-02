import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Hybrid-ready Hardware GPS Tracker Ingest Endpoint.
 * Accepts coordinates from SIM-card GPS trackers mapped by gpsDeviceId on Cart.
 */
export async function POST(request: Request) {
  const apiKey = request.headers.get("x-api-key");
  const expectedKey =
    process.env.TRACKING_INGEST_KEY || "jozo-gps-ingest-key-2026";

  if (!apiKey || apiKey !== expectedKey) {
    return NextResponse.json({ error: "Unauthorized device key." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const gpsDeviceId = String(body.gpsDeviceId ?? "").trim();
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);

    if (!gpsDeviceId || Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return NextResponse.json(
        { error: "gpsDeviceId, latitude, dan longitude wajib diisi." },
        { status: 400 }
      );
    }

    const cart = await prisma.cart.findUnique({
      where: { gpsDeviceId },
      include: {
        driverProfile: { select: { userId: true } },
      },
    });

    if (!cart) {
      return NextResponse.json(
        { error: `Gerobak dengan gpsDeviceId "${gpsDeviceId}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    const openShift = cart.driverProfile
      ? await prisma.shift.findFirst({
          where: { driverUserId: cart.driverProfile.userId, status: "OPEN" },
        })
      : null;

    const log = await prisma.locationLog.create({
      data: {
        userId: cart.driverProfile?.userId ?? null,
        cartId: cart.id,
        shiftId: openShift?.id ?? null,
        source: "HARDWARE_GPS",
        latitude,
        longitude,
        accuracyMeters:
          typeof body.accuracyMeters === "number" ? body.accuracyMeters : null,
        speedMps: typeof body.speedMps === "number" ? body.speedMps : null,
      },
    });

    return NextResponse.json({ ok: true, id: log.id, cartCode: cart.cartCode });
  } catch (err) {
    console.error("Hardware GPS ingest error:", err);
    return NextResponse.json(
      { error: "Gagal memproses data GPS perangkat." },
      { status: 500 }
    );
  }
}
