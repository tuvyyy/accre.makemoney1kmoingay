import { NextResponse } from "next/server";
import { getAdminSession, requireCsrf } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/security/crypto";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";
import { hasAdminPermission, type AdminPermission } from "@/lib/auth/rbac";

function unauthorized(message = "Authentication required") {
  return NextResponse.json({ ok: false, message }, { status: 401 });
}

export async function requireAdminApi(request: Request, options: {
  permission: AdminPermission;
  mutation?: boolean;
  reauth?: boolean;
}) {
  if (isDevAdminAuthBypassEnabled()) return null;

  const session = await getAdminSession();
  if (!session || !session.mfaVerified) return NextResponse.json({ ok: false, code: "ADMIN_SESSION_EXPIRED", message: "Phiên đăng nhập admin không còn hiệu lực. Vui lòng đăng nhập lại." }, { status: 401 });
  if (!hasAdminPermission(session.role, options.permission)) {
    return NextResponse.json({
      code: "FORBIDDEN",
      ok: false,
      message: "Bạn không có quyền thực hiện thao tác này.",
    }, { status: 403 });
  }
  if (options.mutation) {
    const csrfError = await requireCsrf(request, "admin");
    if (csrfError) return csrfError;
  }
  if (options.reauth && session.reauthRequired) {
    return NextResponse.json({
      code: "REAUTH_REQUIRED",
      ok: false,
      message: "Cần xác thực lại tài khoản admin trước khi thực hiện thao tác này.",
    }, { status: 403 });
  }
  return null;
}

export function requireCronSecret(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  return safeEqual(token, env.cronSecret) ? null : unauthorized("Cron authorization is missing or invalid");
}

export function requireEmergencyServerSecret(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  return safeEqual(token, env.adminActionSecret) ? null : unauthorized("Emergency authorization is missing or invalid");
}
