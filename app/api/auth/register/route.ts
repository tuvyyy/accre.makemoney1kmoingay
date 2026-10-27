import { NextResponse } from "next/server";
import { registerCustomer } from "@/lib/auth/customer";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { applyTrackingCookies, resolveTrackingContext } from "@/lib/tracking/visitor";
import { hasTrackingSchema } from "@/lib/tracking/schema";
import { otpPortalEnabled, normalizePhone } from "@/lib/otp/portal-policy";
import { PortalInputError } from "@/lib/otp/portal-service";
import { registerEmailVerifiedCustomer } from "@/lib/auth/registration-email";
import { registrationEmailToken, REGISTRATION_EMAIL_COOKIE } from "@/lib/auth/registration-email-policy";
import { portalError } from "@/lib/otp/portal-http";
import { requireOtpAvailability } from "@/lib/otp/maintenance";

export async function POST(request: Request) {
  const portal = otpPortalEnabled();
  if (portal) {
    const maintenance = await requireOtpAvailability();
    if (maintenance) return maintenance;
  }
  const blocked = enforceRequestBodyLimit(request, 12 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");
  const limit = await consumeRateLimit({ scope: "customer-register", subject: ip, limit: 5, windowSeconds: 3600 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Unable to register" }, { status: 429 });
  const body = await request.json().catch(() => null) as { name?: unknown; email?: unknown; phone?: unknown; password?: unknown; code?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const phone = normalizePhone(typeof body?.phone === "string" ? body.phone : "");
  if (portal ? !phone : name.length < 2 || name.length > 100 || !email.includes("@")) {
    return NextResponse.json({ ok: false, message: portal ? "Nhập SĐT hợp lệ." : "Unable to register" }, { status: 400 });
  }
  try {
    const customer = portal
      ? await registerEmailVerifiedCustomer({ phone: phone ?? "", email, password,
        code: typeof body?.code === "string" ? body.code.trim() : "", token: registrationEmailToken(request) })
      : await registerCustomer({ name, email, password });
    const tracking = await hasTrackingSchema()
      ? await resolveTrackingContext(request, { landingPath: "/register" })
      : null;
    await writeAuditLog({
      eventType: "CUSTOMER_REGISTER_SUCCESS", actorType: "CUSTOMER", actorId: customer.id,
      outcome: "SUCCESS", ip, userAgent, visitorId: tracking?.context.visitorId,
      visitorSessionId: tracking?.context.sessionId, requestId: tracking?.context.requestId,
      entityType: "CUSTOMER", entityId: customer.id,
    });
    const response = NextResponse.json({
      ok: true,
      pendingApproval: customer.approval_status === "PENDING",
      message: customer.approval_status === "PENDING"
        ? "Đăng ký thành công. Tài khoản đang chờ admin duyệt."
        : "Đăng ký thành công. Bạn có thể đăng nhập ngay.",
    }, { headers: { "Cache-Control": "no-store" } });
    if (portal) response.cookies.set(REGISTRATION_EMAIL_COOKIE, "", { httpOnly: true,
      secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
    if (tracking) applyTrackingCookies(response, tracking);
    return response;
  } catch (error) {
    await writeAuditLog({ eventType: "CUSTOMER_REGISTER_FAILURE", actorType: "ANONYMOUS", outcome: "FAILURE", ip, userAgent });
    if (portal) {
      if (error instanceof PortalInputError) return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
      return portalError(error);
    }
    return NextResponse.json({ ok: false, message: error instanceof Error && error.message.startsWith("Password") ? error.message : "Unable to register" }, { status: 400 });
  }
}
