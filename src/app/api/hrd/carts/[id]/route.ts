import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission([
    PERMISSIONS.CARTS_MANAGE,
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.cart.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json(
      { error: "Data gerobak tidak ditemukan." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const updated = await prisma.cart.update({
      where: { id },
      data: {
        cartName: body.cartName ? String(body.cartName).trim() : existing.cartName,
        plateOrSerial:
          body.plateOrSerial !== undefined
            ? body.plateOrSerial
              ? String(body.plateOrSerial).trim()
              : null
            : existing.plateOrSerial,
        gpsDeviceId:
          body.gpsDeviceId !== undefined
            ? body.gpsDeviceId
              ? String(body.gpsDeviceId).trim()
              : null
            : existing.gpsDeviceId,
        condition: body.condition ? String(body.condition) : existing.condition,
        notes:
          body.notes !== undefined
            ? body.notes
              ? String(body.notes).trim()
              : null
            : existing.notes,
      },
    });
    return NextResponse.json({ cart: updated });
  } catch (err) {
    console.error("Update cart error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui data gerobak." },
      { status: 500 }
    );
  }
}
