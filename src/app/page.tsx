import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getDefaultHomeRoute } from "@/lib/permissions";

export default async function HomePage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  redirect(getDefaultHomeRoute(session.role.code, session.role.permissions));
}
