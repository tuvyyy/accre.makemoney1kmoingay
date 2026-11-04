import { NextResponse } from "next/server";
import { authenticateCustomer } from "@/lib/auth/customer";
import { createCustomerSession, requirePreauthCsrf, setSessionCookies } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { applyTrackingCookies, resolveTrackingContext } from "@/lib/tracking/visitor";
import { hasTrackingSchema } from "@/lib/tracking/schema";
import { cookies } from "next/headers";
import { normalizePortalLoginIdentifier, otpPortalEnabled, OTP_DEVICE_COOKIE } from "@/lib/otp/portal-policy";
import { authenticatePortalCustomer } from "@/lib/otp/portal-service";
import { requireOtpAvailability } from "@/lib/otp/maintenance";
import { isStorefrontPreviewCustomer } from "@/lib/storefront-preview";

export async function POST(request: Request) {
  const portal = otpPortalEnabled();
  if (portal) {
    const maintenance = await requireOtpAvailability();
    if (maintenance) return maintenance;
  }
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");
  const body = await request.json().catch(() => null) as { email?: unknown; phone?: unknown; password?: unknown; rememberMe?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const identifier = portal ? normalizePortalLoginIdentifier(typeof body?.phone === "string" ? body.phone : email) ?? "" : email;
  if (!identifier || !password || password.length > 128) {
    return NextResponse.json({ ok: false, message: "Thông tin đăng nhập không đúng." }, { status: 401 });
  }
  const limit = await consumeRateLimit({ scope: "customer-login", subject: `${ip}:${identifier}`, limit: 8, windowSeconds: 900, blockSeconds: 1800 });
  if (!limit.allowed) {
    await writeAuditLog({
      eventType: "CUSTOMER_LOGIN_FAILURE", actorType: "ANONYMOUS", outcome: "DENIED",
      ip, userAgent, metadata: { reason: "RATE_LIMITED" },
    });
    return NextResponse.json({ ok: false, message: "Đăng nhập quá nhiều lần. Vui lòng thử lại sau." }, { status: 429 });
  }
  let rejectionReason = "CREDENTIALS_REJECTED";
  const customer = portal
    ? await authenticatePortalCustomer(identifier, password, reason => { rejectionReason = reason; })
    : await authenticateCustomer(email, password);
  if (!customer) {
    // Private diagnostic only. The public response stays identical for missing
    // accounts and wrong passwords, and never includes credentials.
    await writeAuditLog({ eventType: "CUSTOMER_LOGIN_FAILURE", actorType: "ANONYMOUS", outcome: "FAILURE", ip, userAgent,
      metadata: { reason: rejectionReason } });
    return NextResponse.json({ ok: false, message: "Thông tin đăng nhập không đúng." }, { status: 401 });
  }
  if (customer.approval_status === "PENDING") {
    await writeAuditLog({ eventType: "CUSTOMER_LOGIN_FAILURE", actorType: "CUSTOMER", actorId: customer.id, outcome: "DENIED", ip, userAgent, metadata: { reason: "ACCOUNT_PENDING" } });
    return NextResponse.json({
      code: "ACCOUNT_PENDING",
      ok: false,
      message: "Tài khoản đang chờ admin duyệt.",
    }, { status: 403 });
  }
  if (customer.approval_status === "REJECTED") {
    await writeAuditLog({ eventType: "CUSTOMER_LOGIN_FAILURE", actorType: "CUSTOMER", actorId: customer.id, outcome: "DENIED", ip, userAgent, metadata: { reason: "ACCOUNT_REJECTED" } });
    return NextResponse.json({
      code: "ACCOUNT_REJECTED",
      ok: false,
      message: "Yêu cầu đăng ký đã bị từ chối. Vui lòng liên hệ admin.",
    }, { status: 403 });
  }
  if (!customer.is_active) {
    await writeAuditLog({ eventType: "CUSTOMER_LOGIN_FAILURE", actorType: "CUSTOMER", actorId: customer.id, outcome: "DENIED", ip, userAgent, metadata: { reason: "ACCOUNT_DISABLED" } });
    return NextResponse.json({
      code: "ACCOUNT_DISABLED",
      ok: false,
      message: "Tài khoản đang bị tạm khóa. Vui lòng liên hệ admin.",
    }, { status: 403 });
  }
  const rememberMe = portal && body?.rememberMe === true;
  const session = await createCustomerSession(customer.id, { ip, userAgent, rememberMe, deviceToken: (await cookies()).get(OTP_DEVICE_COOKIE)?.value });
  const tracking = await hasTrackingSchema()
    ? await resolveTrackingContext(request, { customerId: customer.id, landingPath: "/login" })
    : null;
  await writeAuditLog({
    eventType: "CUSTOMER_LOGIN_SUCCESS", actorType: "CUSTOMER", actorId: customer.id,
    outcome: "SUCCESS", ip, userAgent, authSessionId: session.sessionId,
    visitorId: tracking?.context.visitorId, visitorSessionId: tracking?.context.sessionId,
    requestId: tracking?.context.requestId, entityType: "CUSTOMER", entityId: customer.id,
  });
  const preview = await isStorefrontPreviewCustomer(customer.id);
  const response = NextResponse.json({ ok: true, redirectTo: preview ? "/" : portal ? "/otp" : "/" });
  setSessionCookies(response, "customer", session.rawToken, session.csrfToken, rememberMe);
  if ("deviceToken" in session && typeof session.deviceToken === "string") {
    response.cookies.set(OTP_DEVICE_COOKIE, session.deviceToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 365 * 86400 });
  }
  if (tracking) applyTrackingCookies(response, tracking);
  return response;
}
