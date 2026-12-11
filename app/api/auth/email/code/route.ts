import { NextResponse } from "next/server";
import { getCustomerSession, requireCsrf } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { portalError, portalHeaders } from "@/lib/otp/portal-http";
import { issueCustomerEmailVerification } from "@/lib/auth/customer-email";
import { RegistrationEmailUnavailable } from "@/lib/auth/registration-email-delivery";
import { normalizeRegistrationEmail } from "@/lib/auth/registration-email-policy";
import { CUSTOMER_EMAIL_COOKIE, CUSTOMER_EMAIL_TTL_SECONDS, customerEmailToken } from "@/lib/auth/customer-email-policy";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 4 * 1024) ?? await requireCsrf(request, "customer");
  if (blocked) return blocked;
  const session = await getCustomerSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Vui lòng đăng nhập lại." }, { status: 401, headers: portalHeaders });
  }
  const body = await request.json().catch(() => null);
  const email = normalizeRegistrationEmail(body?.email);
  if (!email) {
    return NextResponse.json({ ok: false, message: "Nhập email hợp lệ." }, { status: 400, headers: portalHeaders });
  }
  for (const limit of [
    { scope: "customer-email-ip", subject: clientAddress(request), limit: 10, windowSeconds: 3600 },
    { scope: "customer-email-customer", subject: session.customer_id, limit: 5, windowSeconds: 3600 },
    { scope: "customer-email-address", subject: email, limit: 5, windowSeconds: 3600 },
    { scope: "customer-email-cooldown", subject: session.customer_id, limit: 1, windowSeconds: 60 },
  ]) {
    const result = await consumeRateLimit(limit);
    if (!result.allowed) {
      return NextResponse.json(
        { ok: false, message: "Bạn gửi mã quá nhanh hoặc đã đạt giới hạn. Vui lòng thử lại sau." },
        { status: 429, headers: { ...portalHeaders, "Retry-After": String(result.retryAfter || 60) } },
      );
    }
  }
  try {
    const issued = await issueCustomerEmailVerification(session.customer_id, email, customerEmailToken(request));
    await writeAuditLog({
      eventType: "CUSTOMER_EMAIL_VERIFICATION_REQUESTED",
      actorType: "CUSTOMER",
      actorId: session.customer_id,
      outcome: "SUCCESS",
      ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
      entityType: "CUSTOMER",
      entityId: session.customer_id,
    });
    const response = NextResponse.json(
      {
        ok: true,
        expiresIn: CUSTOMER_EMAIL_TTL_SECONDS,
        retryAfter: 60,
        message: "Đã gửi mã xác thực tới email. Kiểm tra cả thư rác nếu chưa thấy mã.",
      },
      { headers: portalHeaders },
    );
    response.cookies.set(CUSTOMER_EMAIL_COOKIE, issued.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: CUSTOMER_EMAIL_TTL_SECONDS,
    });
    return response;
  } catch (error) {
    if (error instanceof RegistrationEmailUnavailable) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 503, headers: portalHeaders });
    }
    return portalError(error, { operation: "customer-email-code" });
  }
}
