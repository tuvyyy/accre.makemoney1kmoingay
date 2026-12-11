import { NextResponse } from "next/server";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { requireOtpAvailability } from "@/lib/otp/maintenance";
import { normalizePhone, otpPortalEnabled } from "@/lib/otp/portal-policy";
import { portalError, portalHeaders } from "@/lib/otp/portal-http";
import { normalizeRegistrationEmail } from "@/lib/auth/registration-email-policy";
import { RegistrationEmailUnavailable } from "@/lib/auth/registration-email-delivery";
import { issuePasswordResetEmail } from "@/lib/auth/password-reset";
import {
  PASSWORD_RESET_COOKIE,
  PASSWORD_RESET_TTL_SECONDS,
  passwordResetToken,
} from "@/lib/auth/password-reset-policy";

export async function POST(request: Request) {
  const portal = otpPortalEnabled();
  const blocked = (portal ? await requireOtpAvailability() : null)
    ?? enforceRequestBodyLimit(request, 4 * 1024)
    ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  try {
    const body = await request.json().catch(() => null);
    const raw = typeof body?.identifier === "string"
      ? body.identifier
      : typeof body?.email === "string"
        ? body.email
        : typeof body?.phone === "string"
          ? body.phone
          : "";
    const email = normalizeRegistrationEmail(raw);
    const phone = portal ? normalizePhone(raw) : null;
    const normalized = email ?? phone;
    if (!normalized) {
      return NextResponse.json(
        { ok: false, message: portal ? "Nhập SĐT hoặc email hợp lệ." : "Nhập email hợp lệ." },
        { status: 400, headers: portalHeaders },
      );
    }
    const ip = clientAddress(request);
    const userAgent = request.headers.get("user-agent");
    for (const limit of [
      { scope: "password-reset-ip", subject: ip, limit: 10, windowSeconds: 3600 },
      { scope: "password-reset-identifier", subject: normalized, limit: 5, windowSeconds: 3600 },
      { scope: "password-reset-cooldown", subject: normalized, limit: 1, windowSeconds: 60 },
    ]) {
      const result = await consumeRateLimit(limit);
      if (!result.allowed) {
        return NextResponse.json(
          { ok: false, message: "Bạn gửi mã quá nhanh hoặc đã đạt giới hạn. Vui lòng thử lại sau." },
          { status: 429, headers: { ...portalHeaders, "Retry-After": String(result.retryAfter || 60) } },
        );
      }
    }
    const issued = await issuePasswordResetEmail(normalized, passwordResetToken(request));
    await writeAuditLog({
      eventType: "CUSTOMER_PASSWORD_RESET_REQUESTED",
      actorType: issued.customerId ? "CUSTOMER" : "ANONYMOUS",
      actorId: issued.customerId,
      outcome: issued.token ? "SUCCESS" : "UNKNOWN",
      ip,
      userAgent,
      entityType: issued.customerId ? "CUSTOMER" : null,
      entityId: issued.customerId,
    });
    const response = NextResponse.json(
      {
        ok: true,
        expiresIn: PASSWORD_RESET_TTL_SECONDS,
        retryAfter: 60,
        message: "Nếu tài khoản tồn tại và đã có email, mã xác thực 6 số đã được gửi tới email của bạn. Kiểm tra cả thư rác nếu chưa thấy. Tài khoản chưa có email thì liên hệ shop để được hỗ trợ.",
      },
      { headers: portalHeaders },
    );
    if (issued.token) {
      response.cookies.set(PASSWORD_RESET_COOKIE, issued.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: PASSWORD_RESET_TTL_SECONDS,
      });
    }
    return response;
  } catch (error) {
    if (error instanceof RegistrationEmailUnavailable) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 503, headers: portalHeaders });
    }
    return portalError(error);
  }
}
