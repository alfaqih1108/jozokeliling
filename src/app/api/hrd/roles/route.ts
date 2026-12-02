import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS, parseJsonArray } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission([
    PERMISSIONS.HRD_MANAGE,
    PERMISSIONS.ROLES_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const roles = await prisma.role.findMany({
    orderBy: [{ isSystemRole: "desc" }, { createdAt: "asc" }],
    include: {
      _count: { select: { users: true } },
    },
  });

  return NextResponse.json({
    roles: roles.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      permissions: parseJsonArray(r.permissions),
      requiredIdentityFields: parseJsonArray(r.requiredIdentityFields),
      isSystemRole: r.isSystemRole,
      userCount: r._count.users,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requirePermission([
    PERMISSIONS.ROLES_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const rawCode = String(body.code ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "_");
    const name = String(body.name ?? "").trim();
    const description = body.description ? String(body.description).trim() : null;
    const permissions: string[] = Array.isArray(body.permissions)
      ? body.permissions.map(String)
      : [];
    const requiredIdentityFields: string[] = Array.isArray(
      body.requiredIdentityFields
    )
      ? body.requiredIdentityFields.map(String)
      : ["fullName", "phone"];

    if (!rawCode || !name) {
      return NextResponse.json(
        { error: "Kode role dan nama role wajib diisi." },
        { status: 400 }
      );
    }

    if (rawCode === "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Role SUPER_ADMIN tidak dapat dibuat ulang." },
        { status: 403 }
      );
    }

    // Prevent non-SuperAdmin from creating a role with full admin or QRIS mutation privileges
    const restrictedPerms: string[] = [PERMISSIONS.USERS_MANAGE, PERMISSIONS.QRIS_MANAGE];
    const safePermissions =
      auth.session.role.code === "SUPER_ADMIN"
        ? permissions
        : permissions.filter((p) => !restrictedPerms.includes(p));

    const existing = await prisma.role.findUnique({ where: { code: rawCode } });
    if (existing) {
      return NextResponse.json(
        { error: `Kode role "${rawCode}" sudah digunakan.` },
        { status: 409 }
      );
    }

    const created = await prisma.role.create({
      data: {
        code: rawCode,
        name,
        description,
        permissions: JSON.stringify(safePermissions),
        requiredIdentityFields: JSON.stringify(requiredIdentityFields),
        isSystemRole: false,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: auth.session.userId,
        action: "CREATE_ROLE",
        targetType: "ROLE",
        targetId: created.id,
        details: `Menambahkan role ${created.code} (${created.name})`,
      },
    });

    return NextResponse.json(
      {
        role: {
          ...created,
          permissions: safePermissions,
          requiredIdentityFields,
          userCount: 0,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create role error:", err);
    return NextResponse.json(
      { error: "Gagal menambahkan role baru." },
      { status: 500 }
    );
  }
}
