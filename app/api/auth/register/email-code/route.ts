import { NextResponse } from "next/server";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { requireOtpAvailability } from "@/lib/otp/maintenance";
import { normalizePhone } from "@/lib/otp/portal-policy";
import { portalError, portalHeaders, portalUnavailable } from "@/lib/otp/portal-http";
import { issueRegistrationEmail } from "@/lib/auth/registration-email";
import { RegistrationEmailUnavailable } from "@/lib/auth/registration-email-delivery";
import { normalizeRegistrationEmail, registrationEmailToken, REGISTRATION_EMAIL_COOKIE, REGISTRATION_EMAIL_TTL_SECONDS } from "@/lib/auth/registration-email-policy";

export async function POST(request: Request) {
  const blocked = await requireOtpAvailability() ?? enforceRequestBodyLimit(request, 4 * 1024)
    ?? await requirePreauthCsrf(request) ?? portalUnavailable();
  if (blocked) return blocked;
  try {
    const body = await request.json().catch(() => null);
    const phone = normalizePhone(typeof body?.phone === "string" ? body.phone : "");
    const email = normalizeRegistrationEmail(body?.email);
    if (!phone || !email) return NextResponse.json({ ok: false, message: "Nhập SĐT và email hợp lệ." }, { status: 400, headers: portalHeaders });
    for (const limit of [
      { scope: "register-email-ip", subject: clientAddress(request), limit: 10, windowSeconds: 3600 },
      { scope: "register-email-address", subject: email, limit: 5, windowSeconds: 3600 },
      { scope: "register-email-phone", subject: phone, limit: 5, windowSeconds: 3600 },
      { scope: "register-email-cooldown", subject: email, limit: 1, windowSeconds: 60 },
    ]) {
      const result = await consumeRateLimit(limit);
      if (!result.allowed) return NextResponse.json({ ok: false, message: "Bạn gửi mã quá nhanh hoặc đã đạt giới hạn. Vui lòng thử lại sau." },
        { status: 429, headers: { ...portalHeaders, "Retry-After": String(result.retryAfter || 60) } });
    }
    const token = await issueRegistrationEmail(phone, email, registrationEmailToken(request));
    const response = NextResponse.json({ ok: true, expiresIn: REGISTRATION_EMAIL_TTL_SECONDS, retryAfter: 60,
      message: "Đã gửi mã xác thực tới email. Kiểm tra cả thư rác nếu chưa thấy mã." }, { headers: portalHeaders });
    response.cookies.set(REGISTRATION_EMAIL_COOKIE, token, { httpOnly: true,
      secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: REGISTRATION_EMAIL_TTL_SECONDS });
    return response;
  } catch (error) {
    if (error instanceof RegistrationEmailUnavailable) return NextResponse.json({ ok: false, message: error.message }, { status: 503, headers: portalHeaders });
    return portalError(error);
  }
}
