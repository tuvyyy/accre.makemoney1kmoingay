import { NextResponse } from "next/server";
import { getCustomerSession, requireCsrf } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { portalError, portalHeaders } from "@/lib/otp/portal-http";
import { confirmCustomerEmail } from "@/lib/auth/customer-email";
import { CUSTOMER_EMAIL_COOKIE, customerEmailToken } from "@/lib/auth/customer-email-policy";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 4 * 1024) ?? await requireCsrf(request, "customer");
  if (blocked) return blocked;
  const session = await getCustomerSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Vui lòng đăng nhập lại." }, { status: 401, headers: portalHeaders });
  }
  const limit = await consumeRateLimit({
    scope: "customer-email-verify",
    subject: session.customer_id,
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
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");
  try {
    const body = await request.json().catch(() => null);
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const { email } = await confirmCustomerEmail({
      customerId: session.customer_id,
      code,
      token: customerEmailToken(request),
    });
    await writeAuditLog({
      eventType: "CUSTOMER_EMAIL_VERIFIED",
      actorType: "CUSTOMER",
      actorId: session.customer_id,
      outcome: "SUCCESS",
      ip,
      userAgent,
      entityType: "CUSTOMER",
      entityId: session.customer_id,
    });
    const response = NextResponse.json(
      { ok: true, email, message: "Đã liên kết email. Khi quên mật khẩu, bạn có thể tự lấy lại qua email này." },
      { headers: portalHeaders },
    );
    response.cookies.set(CUSTOMER_EMAIL_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    await writeAuditLog({
      eventType: "CUSTOMER_EMAIL_VERIFY_FAILURE",
      actorType: "CUSTOMER",
      actorId: session.customer_id,
      outcome: "FAILURE",
      ip,
      userAgent,
    }).catch(() => {});
    return portalError(error, { operation: "customer-email-verify" });
  }
}
