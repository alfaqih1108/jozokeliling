import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import {
  decryptManagedPassword,
  encryptManagedPassword,
  generateRandomPasswordServer,
} from "@/lib/credential-crypto";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS, hasPermission, parseJsonArray } from "@/lib/permissions";

export const dynamic = "force-dynamic";

function slugifyUsernameBase(fullName: string, fallbackPrefix = "user"): string {
  const cleaned = fullName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(".");
  return cleaned || fallbackPrefix;
}

export async function GET() {
  const auth = await requirePermission([
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
    PERMISSIONS.QRIS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const isSuperAdmin = auth.session.role.code === "SUPER_ADMIN";
  const canManageCredentials =
    isSuperAdmin ||
    hasPermission(auth.session.role.permissions, PERMISSIONS.HRD_MANAGE) ||
    hasPermission(auth.session.role.permissions, PERMISSIONS.USERS_MANAGE);

  const users = await prisma.user.findMany({
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      username: true,
      passwordEncrypted: true,
      fullName: true,
      nik: true,
      phone: true,
      address: true,
      joinDate: true,
      status: true,
      mustChangePassword: true,
      createdAt: true,
      role: {
        select: {
          id: true,
          code: true,
          name: true,
          permissions: true,
        },
      },
      driverProfile: {
        select: {
          id: true,
          driverCode: true,
          assignedArea: true,
          dailyTarget: true,
          cart: {
            select: {
              id: true,
              cartCode: true,
              cartName: true,
            },
          },
          qrisProfile: {
            select: {
              id: true,
              label: true,
              merchantName: true,
            },
          },
        },
      },
      shifts: {
        orderBy: { startedAt: "desc" },
        take: 1,
        select: {
          status: true,
          startedAt: true,
          endedAt: true,
        },
      },
    },
  });

  return NextResponse.json({
    users: users.map((u) => {
      const canSeeThisUserPwd =
        canManageCredentials && (isSuperAdmin || u.role.code !== "SUPER_ADMIN");
      return {
        id: u.id,
        username: u.username,
        managedPassword: canSeeThisUserPwd
          ? decryptManagedPassword(u.passwordEncrypted)
          : null,
        fullName: u.fullName,
        nik: u.nik,
        phone: u.phone,
        address: u.address,
        joinDate: u.joinDate,
        status: u.status,
        mustChangePassword: u.mustChangePassword,
        createdAt: u.createdAt,
        role: {
          id: u.role.id,
          code: u.role.code,
          name: u.role.name,
          permissions: parseJsonArray(u.role.permissions),
        },
        driverProfile: u.driverProfile,
        latestShift: u.shifts[0] ?? null,
      };
    }),
  });
}

export async function POST(request: Request) {
  const auth = await requirePermission([
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const rawUsername = String(body.username ?? "")
      .trim()
      .toLowerCase();
    const rawPassword = String(body.password ?? "").trim();
    const fullName = String(body.fullName ?? "").trim();
    const nik = body.nik ? String(body.nik).trim() : null;
    const phone = body.phone ? String(body.phone).trim() : null;
    const address = body.address ? String(body.address).trim() : null;
    const joinDate = body.joinDate ? new Date(String(body.joinDate)) : new Date();
    const roleId = String(body.roleId ?? "");
    const mustChangePassword = Boolean(body.mustChangePassword ?? false);

    // Driver / field identity fields
    const requestedDriverCode = body.driverCode
      ? String(body.driverCode).trim().toUpperCase()
      : null;
    const cartId = body.cartId ? String(body.cartId).trim() : null;
    const assignedArea = body.assignedArea
      ? String(body.assignedArea).trim()
      : null;
    const dailyTarget = Number(body.dailyTarget ?? 500000);

    if (!fullName || !roleId) {
      return NextResponse.json(
        { error: "Nama lengkap dan role wajib diisi." },
        { status: 400 }
      );
    }

    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) {
      return NextResponse.json({ error: "Role tidak ditemukan." }, { status: 404 });
    }

    if (
      role.code === "SUPER_ADMIN" &&
      auth.session.role.code !== "SUPER_ADMIN"
    ) {
      return NextResponse.json(
        { error: "Hanya Super Admin yang dapat membuat akun Super Admin." },
        { status: 403 }
      );
    }

    // Auto-generate username if omitted, or validate uniqueness if provided
    let finalUsername = rawUsername;
    if (!finalUsername) {
      const base = slugifyUsernameBase(fullName, role.code.toLowerCase());
      let candidate = base;
      let suffix = 1;
      // Find unused username
      while (await prisma.user.findUnique({ where: { username: candidate } })) {
        suffix += 1;
        candidate = `${base}${suffix}`;
      }
      finalUsername = candidate;
    } else {
      const existingUser = await prisma.user.findUnique({
        where: { username: finalUsername },
      });
      if (existingUser) {
        return NextResponse.json(
          { error: `Username "${finalUsername}" sudah digunakan.` },
          { status: 409 }
        );
      }
    }

    const finalPassword = rawPassword || generateRandomPasswordServer(10);
    if (finalPassword.length < 6) {
      return NextResponse.json(
        { error: "Password minimal 6 karakter." },
        { status: 400 }
      );
    }

    // Validate required identity fields defined on the selected role
    const requiredFields = parseJsonArray(role.requiredIdentityFields);
    const fieldValues: Record<string, unknown> = {
      fullName,
      nik,
      phone,
      address,
      joinDate: body.joinDate,
      assignedArea,
      cartId,
      dailyTarget,
    };

    const missingFields = requiredFields.filter((f) => {
      const val = fieldValues[f];
      return val === null || val === undefined || String(val).trim() === "";
    });

    if (missingFields.length > 0) {
      return NextResponse.json(
        {
          error: `Field identitas wajib belum diisi untuk role ${role.name}: ${missingFields.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const rolePerms = parseJsonArray(role.permissions);
    const needsDriverProfile =
      role.code === "DRIVER" ||
      rolePerms.includes(PERMISSIONS.POS_ACCESS) ||
      Boolean(requestedDriverCode) ||
      Boolean(cartId);

    if (cartId) {
      const cart = await prisma.cart.findUnique({
        where: { id: cartId },
        include: { driverProfile: true },
      });
      if (!cart) {
        return NextResponse.json(
          { error: "ID Gerobak tidak ditemukan." },
          { status: 404 }
        );
      }
      if (cart.driverProfile) {
        return NextResponse.json(
          { error: `Gerobak ${cart.cartCode} sedang dipakai oleh driver lain.` },
          { status: 409 }
        );
      }
    }

    let finalDriverCode = requestedDriverCode;
    if (needsDriverProfile && !finalDriverCode) {
      const allProfiles = await prisma.driverProfile.findMany({
        select: { driverCode: true },
      });
      let maxNum = 0;
      for (const p of allProfiles) {
        const m = p.driverCode.match(/(\d+)$/);
        if (m) {
          const num = Number.parseInt(m[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
      finalDriverCode = `JLG-DRV-${String(maxNum + 1).padStart(3, "0")}`;
    }

    if (finalDriverCode) {
      const dupDriverCode = await prisma.driverProfile.findUnique({
        where: { driverCode: finalDriverCode },
      });
      if (dupDriverCode) {
        return NextResponse.json(
          { error: `ID Driver "${finalDriverCode}" sudah digunakan.` },
          { status: 409 }
        );
      }
    }

    const passwordHash = await hashPassword(finalPassword);
    const passwordEncrypted = encryptManagedPassword(finalPassword);

    const createdUser = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          username: finalUsername,
          passwordHash,
          passwordEncrypted,
          fullName,
          nik,
          phone,
          address,
          joinDate,
          roleId,
          status: "ACTIVE",
          mustChangePassword,
        },
      });

      if (needsDriverProfile && finalDriverCode) {
        await tx.driverProfile.create({
          data: {
            userId: u.id,
            driverCode: finalDriverCode,
            cartId: cartId || null,
            assignedArea,
            dailyTarget: Number.isNaN(dailyTarget) ? 500000 : dailyTarget,
          },
        });
      }

      if (cartId) {
        await tx.cart.update({
          where: { id: cartId },
          data: { condition: "IN_USE" },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.session.userId,
          action: "CREATE_USER",
          targetType: "USER",
          targetId: u.id,
          details: `Membuat akun ${u.username} (${role.code})${finalDriverCode ? ` dengan ID Driver ${finalDriverCode}` : ""}`,
        },
      });

      return u;
    });

    return NextResponse.json(
      {
        user: {
          id: createdUser.id,
          username: createdUser.username,
          fullName: createdUser.fullName,
          managedPassword: finalPassword,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create user error:", err);
    return NextResponse.json(
      { error: "Gagal membuat akun baru." },
      { status: 500 }
    );
  }
}
