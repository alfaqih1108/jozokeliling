import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission([
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.CARTS_MANAGE,
    PERMISSIONS.TRACKING_VIEW,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const carts = await prisma.cart.findMany({
    orderBy: { cartCode: "asc" },
    include: {
      driverProfile: {
        include: {
          user: {
            select: { id: true, username: true, fullName: true, status: true },
          },
        },
      },
    },
  });

  return NextResponse.json({ carts });
}

export async function POST(request: Request) {
  const auth = await requirePermission([
    PERMISSIONS.CARTS_MANAGE,
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    let cartCode = String(body.cartCode ?? "")
      .trim()
      .toUpperCase();
    const cartName = String(body.cartName ?? "").trim();
    const plateOrSerial = body.plateOrSerial
      ? String(body.plateOrSerial).trim()
      : null;
    const gpsDeviceId = body.gpsDeviceId
      ? String(body.gpsDeviceId).trim()
      : null;
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!cartCode) {
      const count = await prisma.cart.count();
      cartCode = `GRB-${String(count + 1).padStart(3, "0")}`;
    }
    if (!cartName) {
      return NextResponse.json(
        { error: "Nama unit gerobak wajib diisi." },
        { status: 400 }
      );
    }

    const exists = await prisma.cart.findUnique({ where: { cartCode } });
    if (exists) {
      return NextResponse.json(
        { error: `ID Gerobak "${cartCode}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const created = await prisma.cart.create({
      data: {
        cartCode,
        cartName,
        plateOrSerial,
        gpsDeviceId: gpsDeviceId || null,
        notes,
        condition: "READY",
      },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: auth.session.userId,
        action: "CREATE_CART",
        targetType: "CART",
        targetId: created.id,
        details: `Menambahkan gerobak ${created.cartCode} (${created.cartName})`,
      },
    });

    return NextResponse.json({ cart: created }, { status: 201 });
  } catch (err) {
    console.error("Create cart error:", err);
    return NextResponse.json(
      { error: "Gagal menambahkan gerobak." },
      { status: 500 }
    );
  }
}
