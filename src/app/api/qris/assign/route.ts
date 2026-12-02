import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

/**
 * Enforces 1 Driver = 1 Unique QRIS assignment.
 */
export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.QRIS_MANAGE);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const qrisProfileId = String(body.qrisProfileId ?? "");
    const driverProfileId = body.driverProfileId
      ? String(body.driverProfileId)
      : null;

    if (!qrisProfileId) {
      return NextResponse.json(
        { error: "qrisProfileId wajib diisi." },
        { status: 400 }
      );
    }

    const qris = await prisma.qrisProfile.findUnique({
      where: { id: qrisProfileId },
      include: {
        driverProfile: {
          include: { user: { select: { fullName: true } } },
        },
      },
    });

    if (!qris) {
      return NextResponse.json(
        { error: "Profil QRIS tidak ditemukan." },
        { status: 404 }
      );
    }

    // If unassigning
    if (!driverProfileId) {
      if (qris.driverProfile) {
        await prisma.driverProfile.update({
          where: { id: qris.driverProfile.id },
          data: { qrisProfileId: null },
        });
      }
      return NextResponse.json({ ok: true, unassigned: true });
    }

    // Strict 1-to-1 check: reject if already assigned to another driver!
    if (qris.driverProfile && qris.driverProfile.id !== driverProfileId) {
      return NextResponse.json(
        {
          error: `Aturan 1 Driver = 1 QRIS: ${qris.label} sudah terpasang ke driver ${qris.driverProfile.user.fullName} (${qris.driverProfile.driverCode}). Lepas terlebih dahulu jika ingin memindahkan.`,
        },
        { status: 409 }
      );
    }

    const driver = await prisma.driverProfile.findUnique({
      where: { id: driverProfileId },
      include: { user: { select: { fullName: true } } },
    });

    if (!driver) {
      return NextResponse.json(
        { error: "Profil driver tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.driverProfile.update({
      where: { id: driverProfileId },
      data: { qrisProfileId },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: auth.session.userId,
        action: "ASSIGN_QRIS",
        targetType: "DRIVER_PROFILE",
        targetId: driverProfileId,
        details: `Menautkan ${qris.label} ke ${driver.user.fullName} (${driver.driverCode})`,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Assign QRIS error:", err);
    return NextResponse.json(
      { error: "Gagal menautkan QRIS ke driver." },
      { status: 500 }
    );
  }
}
