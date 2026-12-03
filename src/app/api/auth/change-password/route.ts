import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { encryptManagedPassword } from "@/lib/credential-crypto";
import { requireAuth } from "@/lib/api-auth";
import { getDefaultHomeRoute } from "@/lib/permissions";

export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const currentPassword = String(body.currentPassword ?? "");
    const newPassword = String(body.newPassword ?? "");

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "Password baru minimal 6 karakter." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: auth.session.userId },
    });

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Password saat ini tidak sesuai." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(newPassword);
    const passwordEncrypted = encryptManagedPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, passwordEncrypted, mustChangePassword: false },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "CHANGE_PASSWORD",
        targetType: "USER",
        targetId: user.id,
      },
    });

    return NextResponse.json({
      ok: true,
      redirectTo: getDefaultHomeRoute(
        auth.session.role.code,
        auth.session.role.permissions
      ),
    });
  } catch (err) {
    console.error("Change password error:", err);
    return NextResponse.json(
      { error: "Gagal mengubah password." },
      { status: 500 }
    );
  }
}
