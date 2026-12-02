import { NextResponse } from "next/server";
import { getCurrentSession, AuthenticatedSession } from "./auth";
import { PermissionKey, hasPermission } from "./permissions";

export async function requireAuth(): Promise<
  | { session: AuthenticatedSession; error?: never }
  | { session?: never; error: NextResponse }
> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      error: NextResponse.json(
        { error: "Sesi tidak valid atau telah berakhir. Silakan login kembali." },
        { status: 401 }
      ),
    };
  }
  return { session };
}

export async function requirePermission(
  permission: PermissionKey | PermissionKey[]
): Promise<
  | { session: AuthenticatedSession; error?: never }
  | { session?: never; error: NextResponse }
> {
  const authResult = await requireAuth();
  if (authResult.error) return authResult;

  const { session } = authResult;
  const requiredList = Array.isArray(permission) ? permission : [permission];
  const allowed =
    session.role.code === "SUPER_ADMIN" ||
    requiredList.some((p) => hasPermission(session.role.permissions, p));

  if (!allowed) {
    return {
      error: NextResponse.json(
        { error: "Anda tidak memiliki hak akses untuk tindakan ini." },
        { status: 403 }
      ),
    };
  }

  return { session };
}
