import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission([
    PERMISSIONS.ROLES_MANAGE,
    PERMISSIONS.USERS_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const target = await prisma.role.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: "Role tidak ditemukan." }, { status: 404 });
  }

  if (target.code === "SUPER_ADMIN" && auth.session.role.code !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Role SUPER_ADMIN hanya dapat diubah oleh Super Admin." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const name = body.name ? String(body.name).trim() : target.name;
    const description =
      body.description !== undefined
        ? body.description
          ? String(body.description).trim()
          : null
        : target.description;

    const permissions: string[] | undefined = Array.isArray(body.permissions)
      ? body.permissions.map(String)
      : undefined;
    const requiredIdentityFields: string[] | undefined = Array.isArray(
      body.requiredIdentityFields
    )
      ? body.requiredIdentityFields.map(String)
      : undefined;

    const restrictedPerms: string[] = [PERMISSIONS.USERS_MANAGE, PERMISSIONS.QRIS_MANAGE];
    const finalPermissions =
      permissions && auth.session.role.code !== "SUPER_ADMIN"
        ? permissions.filter((p) => !restrictedPerms.includes(p))
        : permissions;

    const updated = await prisma.role.update({
      where: { id },
      data: {
        name,
        description,
        ...(finalPermissions ? { permissions: JSON.stringify(finalPermissions) } : {}),
        ...(requiredIdentityFields
          ? { requiredIdentityFields: JSON.stringify(requiredIdentityFields) }
          : {}),
      },
    });

    return NextResponse.json({ role: updated });
  } catch (err) {
    console.error("Update role error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui role." },
      { status: 500 }
    );
  }
}
