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
      // Testing mode: per-email cooldown and hourly cap removed; only a per-IP cap
      // remains so the shop's Gmail sender can't be used to spam customers.
      { scope: "password-reset-ip", subject: ip, limit: 30, windowSeconds: 3600 },
    ]) {
      const result = await consumeRateLimit(limit);
      if (!result.allowed) {
        return NextResponse.json(
          { ok: false, message: "Bạn gửi mã quá nhanh hoặc đã đạt giới hạn. Vui lòng thử lại sau." },
          { status: 429, headers: { ...portalHeaders, "Retry-After": String(result.retryAfter || 60) } },
        );
      }
    }
    const recoveryEmail = typeof body?.recoveryEmail === "string" ? body.recoveryEmail.slice(0, 254) : "";
    if (recoveryEmail.trim()) {
      // Linking a new email to a phone-only account is the sensitive path; cap it per phone.
      const result = await consumeRateLimit({ scope: "password-reset-recovery-email", subject: normalized, limit: 6, windowSeconds: 3600 });
      if (!result.allowed) {
        return NextResponse.json(
          { ok: false, message: "Bạn gửi mã quá nhiều lần. Vui lòng thử lại sau." },
          { status: 429, headers: { ...portalHeaders, "Retry-After": String(result.retryAfter || 60) } },
        );
      }
    }
    const issued = await issuePasswordResetEmail(normalized, passwordResetToken(request), recoveryEmail);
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
    if (issued.linksEmail) {
      await writeAuditLog({
        eventType: "CUSTOMER_RECOVERY_EMAIL_REQUESTED",
        actorType: "CUSTOMER",
        actorId: issued.customerId,
        outcome: "SUCCESS",
        ip,
        userAgent,
        entityType: "CUSTOMER",
        entityId: issued.customerId,
      });
    }
    if (issued.skipped === "NO_CUSTOMER" && email && portal) {
      // Unknown email: the form asks for the phone the account was registered with,
      // then links this email to that account.
      return NextResponse.json(
        { ok: false, needsPhone: true, message: "Email này chưa liên kết tài khoản. Nhập SĐT đã đăng ký." },
        { status: 409, headers: portalHeaders },
      );
    }
    if (issued.skipped === "NO_USABLE_EMAIL" && phone) {
      // Phone-only account: the form asks for an email to send the code to and link.
      return NextResponse.json(
        { ok: false, needsEmail: true, message: "Tài khoản chưa có email. Nhập email để nhận mã khôi phục." },
        { status: 409, headers: portalHeaders },
      );
    }
    if (issued.skipped) {
      const message = {
        NO_CUSTOMER: email
          ? "Email này chưa có tài khoản acc re. Kiểm tra lại email hoặc đăng ký tài khoản mới."
          : "SĐT này chưa có tài khoản acc re. Kiểm tra lại hoặc đăng ký tài khoản mới.",
        NO_USABLE_EMAIL: "Tài khoản này chưa liên kết email nên không gửi được mã. Vui lòng liên hệ shop để được hỗ trợ.",
        INACTIVE: "Tài khoản này đang bị khoá. Vui lòng liên hệ shop để được hỗ trợ.",
        REJECTED: "Tài khoản này không được duyệt. Vui lòng liên hệ shop để được hỗ trợ.",
      }[issued.skipped];
      return NextResponse.json({ ok: false, message }, { status: 404, headers: portalHeaders });
    }
    const response = NextResponse.json(
      {
        ok: true,
        expiresIn: PASSWORD_RESET_TTL_SECONDS,
        retryAfter: 60,
        message: issued.linksEmail
          ? "Đã gửi mã 6 số tới email vừa nhập. Kiểm tra cả thư rác nếu chưa thấy."
          : "Đã gửi mã xác thực 6 số tới email của tài khoản. Kiểm tra cả thư rác nếu chưa thấy.",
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
