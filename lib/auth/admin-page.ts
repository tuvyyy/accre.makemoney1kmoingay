import "server-only";

import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { hasAdminPermission, type AdminPermission } from "@/lib/auth/rbac";

export async function requireAdminPagePermission(permission: AdminPermission) {
  const session = await getAdminSession();
  if (!session) redirect("/admin-login");
  if (!session.mfaVerified) redirect("/admin-login?step=mfa");
  if (!hasAdminPermission(session.role, permission)) redirect("/admin?forbidden=1");
  return session;
}
