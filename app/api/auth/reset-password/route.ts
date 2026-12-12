import { NextResponse } from "next/server";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { requireOtpAvailability } from "@/lib/otp/maintenance";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { portalError, portalHeaders } from "@/lib/otp/portal-http";
import { completePasswordReset } from "@/lib/auth/password-reset";
import { PASSWORD_RESET_COOKIE, passwordResetToken } from "@/lib/auth/password-reset-policy";

export async function POST(request: Request) {
  const portal = otpPortalEnabled();
  const blocked = (portal ? await requireOtpAvailability() : null)
    ?? enforceRequestBodyLimit(request, 4 * 1024)
    ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");
  const limit = await consumeRateLimit({
    scope: "password-reset-confirm-ip",
    subject: ip,
    limit: 15,
    windowSeconds: 900,
    blockSeconds: 1800,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, message: "Thử quá nhiều lần. Vui lòng thử lại sau." },
      { status: 429, headers: { ...portalHeaders, "Retry-After": String(limit.retryAfter || 60) } },
    );
  }
  try {
    const body = await request.json().catch(() => null);
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const { customerId, linkedEmail } = await completePasswordReset({
      code,
      newPassword: password,
      token: passwordResetToken(request),
    });
    await writeAuditLog({
      eventType: "CUSTOMER_PASSWORD_RESET_SUCCESS",
      actorType: "CUSTOMER",
      actorId: customerId,
      outcome: "SUCCESS",
      ip,
      userAgent,
      entityType: "CUSTOMER",
      entityId: customerId,
    });
    if (linkedEmail) {
      await writeAuditLog({
        eventType: "CUSTOMER_EMAIL_LINKED_BY_RESET",
        actorType: "CUSTOMER",
        actorId: customerId,
        outcome: "SUCCESS",
        ip,
        userAgent,
        entityType: "CUSTOMER",
        entityId: customerId,
      });
    }
    const response = NextResponse.json(
      { ok: true, message: "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới." },
      { headers: portalHeaders },
    );
    response.cookies.set(PASSWORD_RESET_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    await writeAuditLog({
      eventType: "CUSTOMER_PASSWORD_RESET_FAILURE",
      actorType: "ANONYMOUS",
      outcome: "FAILURE",
      ip,
      userAgent,
    }).catch(() => {});
    return portalError(error);
  }
}
