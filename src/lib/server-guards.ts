import { redirect } from "next/navigation";
import { getCurrentSession, AuthenticatedSession } from "./auth";
import { PermissionKey, getDefaultHomeRoute, hasPermission } from "./permissions";

export async function requirePagePermission(
  permission: PermissionKey | PermissionKey[]
): Promise<AuthenticatedSession> {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.mustChangePassword) {
    redirect("/change-password");
  }

  const requiredList = Array.isArray(permission) ? permission : [permission];
  const allowed =
    session.role.code === "SUPER_ADMIN" ||
    requiredList.some((p) => hasPermission(session.role.permissions, p));

  if (!allowed) {
    redirect(getDefaultHomeRoute(session.role.code, session.role.permissions));
  }

  return session;
}
