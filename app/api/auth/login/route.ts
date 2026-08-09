import { NextResponse } from "next/server";
import { authenticateCustomer } from "@/lib/auth/customer";
import { createCustomerSession, requirePreauthCsrf, setSessionCookies } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { applyTrackingCookies, resolveTrackingContext } from "@/lib/tracking/visitor";
import { hasTrackingSchema } from "@/lib/tracking/schema";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");
  const body = await request.json().catch(() => null) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const limit = await consumeRateLimit({ scope: "customer-login", subject: `${ip}:${email}`, limit: 8, windowSeconds: 900, blockSeconds: 1800 });
  if (!limit.allowed) {
    await writeAuditLog({
      eventType: "CUSTOMER_LOGIN_FAILURE", actorType: "ANONYMOUS", outcome: "DENIED",
      ip, userAgent, metadata: { reason: "RATE_LIMITED" },
    });
    return NextResponse.json({ ok: false, message: "Invalid email or password" }, { status: 429 });
  }
  const customer = await authenticateCustomer(email, password);
  if (!customer) {
    await writeAuditLog({ eventType: "CUSTOMER_LOGIN_FAILURE", actorType: "ANONYMOUS", outcome: "FAILURE", ip, userAgent });
    return NextResponse.json({ ok: false, message: "Invalid email or password" }, { status: 401 });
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
  const session = await createCustomerSession(customer.id, { ip, userAgent });
  const tracking = await hasTrackingSchema()
    ? await resolveTrackingContext(request, { customerId: customer.id, landingPath: "/login" })
    : null;
  await writeAuditLog({
    eventType: "CUSTOMER_LOGIN_SUCCESS", actorType: "CUSTOMER", actorId: customer.id,
    outcome: "SUCCESS", ip, userAgent, authSessionId: session.sessionId,
    visitorId: tracking?.context.visitorId, visitorSessionId: tracking?.context.sessionId,
    requestId: tracking?.context.requestId, entityType: "CUSTOMER", entityId: customer.id,
  });
  const response = NextResponse.json({ ok: true });
  setSessionCookies(response, "customer", session.rawToken, session.csrfToken);
  if (tracking) applyTrackingCookies(response, tracking);
  return response;
}
