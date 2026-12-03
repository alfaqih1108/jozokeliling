import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { encryptManagedPassword } from "@/lib/credential-crypto";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission([
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const targetUser = await prisma.user.findUnique({
    where: { id },
    include: { role: true, driverProfile: true },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
  }

  if (
    targetUser.role.code === "SUPER_ADMIN" &&
    auth.session.role.code !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      { error: "Akun Super Admin hanya dapat diubah oleh Super Admin." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const updateData: Record<string, unknown> = {};

    if (body.username !== undefined) {
      const nextUsername = String(body.username).trim().toLowerCase();
      if (!nextUsername || nextUsername.length < 3) {
        return NextResponse.json(
          { error: "Username minimal 3 karakter." },
          { status: 400 }
        );
      }
      if (nextUsername !== targetUser.username) {
        const dupUser = await prisma.user.findUnique({
          where: { username: nextUsername },
        });
        if (dupUser) {
          return NextResponse.json(
            { error: `Username "${nextUsername}" sudah digunakan akun lain.` },
            { status: 409 }
          );
        }
        updateData.username = nextUsername;
      }
    }

    if (body.fullName) updateData.fullName = String(body.fullName).trim();
    if (body.nik !== undefined)
      updateData.nik = body.nik ? String(body.nik).trim() : null;
    if (body.phone !== undefined)
      updateData.phone = body.phone ? String(body.phone).trim() : null;
    if (body.address !== undefined)
      updateData.address = body.address ? String(body.address).trim() : null;
    if (body.joinDate) updateData.joinDate = new Date(String(body.joinDate));
    if (
      body.status &&
      ["ACTIVE", "SUSPENDED", "INACTIVE"].includes(body.status)
    ) {
      updateData.status = body.status;
    }

    if (body.roleId && body.roleId !== targetUser.roleId) {
      const newRole = await prisma.role.findUnique({ where: { id: body.roleId } });
      if (!newRole) {
        return NextResponse.json(
          { error: "Role tidak ditemukan." },
          { status: 404 }
        );
      }
      if (
        newRole.code === "SUPER_ADMIN" &&
        auth.session.role.code !== "SUPER_ADMIN"
      ) {
        return NextResponse.json(
          { error: "Tidak diizinkan menaikkan role ke SUPER_ADMIN." },
          { status: 403 }
        );
      }
      updateData.roleId = newRole.id;
    }

    const incomingPassword =
      body.password !== undefined && String(body.password).trim().length > 0
        ? String(body.password).trim()
        : body.resetPassword
        ? String(body.resetPassword).trim()
        : null;

    if (incomingPassword !== null) {
      if (incomingPassword.length < 6) {
        return NextResponse.json(
          { error: "Password minimal 6 karakter." },
          { status: 400 }
        );
      }
      updateData.passwordHash = await hashPassword(incomingPassword);
      updateData.passwordEncrypted = encryptManagedPassword(incomingPassword);
      updateData.mustChangePassword = Boolean(body.mustChangePassword ?? false);
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: updateData,
      });

      if (targetUser.driverProfile) {
        const oldCartId = targetUser.driverProfile.cartId;
        const nextCartId =
          body.cartId !== undefined
            ? body.cartId
              ? String(body.cartId)
              : null
            : oldCartId;

        if (nextCartId && nextCartId !== oldCartId) {
          const cart = await tx.cart.findUnique({
            where: { id: nextCartId },
            include: { driverProfile: true },
          });
          if (!cart) {
            throw new Error("CART_NOT_FOUND");
          }
          if (
            cart.driverProfile &&
            cart.driverProfile.id !== targetUser.driverProfile.id
          ) {
            throw new Error("CART_IN_USE");
          }
        }

        const nextDriverCode = body.driverCode
          ? String(body.driverCode).trim().toUpperCase()
          : targetUser.driverProfile.driverCode;

        if (nextDriverCode !== targetUser.driverProfile.driverCode) {
          const dupCode = await tx.driverProfile.findUnique({
            where: { driverCode: nextDriverCode },
          });
          if (dupCode) {
            throw new Error("DRIVER_CODE_EXISTS");
          }
        }

        await tx.driverProfile.update({
          where: { id: targetUser.driverProfile.id },
          data: {
            driverCode: nextDriverCode,
            cartId: nextCartId,
            assignedArea:
              body.assignedArea !== undefined
                ? body.assignedArea
                  ? String(body.assignedArea).trim()
                  : null
                : targetUser.driverProfile.assignedArea,
            dailyTarget:
              body.dailyTarget !== undefined
                ? Number(body.dailyTarget)
                : targetUser.driverProfile.dailyTarget,
          },
        });

        if (oldCartId && oldCartId !== nextCartId) {
          await tx.cart.update({
            where: { id: oldCartId },
            data: { condition: "READY" },
          });
        }
        if (nextCartId && nextCartId !== oldCartId) {
          await tx.cart.update({
            where: { id: nextCartId },
            data: { condition: "IN_USE" },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.session.userId,
          action: incomingPassword ? "UPDATE_USER_PASSWORD" : "UPDATE_USER",
          targetType: "USER",
          targetId: id,
          details: incomingPassword
            ? `Memperbarui akun/password ${targetUser.username}`
            : `Memperbarui akun ${targetUser.username}`,
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === "CART_NOT_FOUND") {
      return NextResponse.json(
        { error: "Gerobak tidak ditemukan." },
        { status: 404 }
      );
    }
    if (err instanceof Error && err.message === "CART_IN_USE") {
      return NextResponse.json(
        { error: "Gerobak tersebut sedang dipakai driver lain." },
        { status: 409 }
      );
    }
    if (err instanceof Error && err.message === "DRIVER_CODE_EXISTS") {
      return NextResponse.json(
        { error: "ID Driver sudah digunakan oleh driver lain." },
        { status: 409 }
      );
    }
    console.error("Update user error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui data akun." },
      { status: 500 }
    );
  }
}
