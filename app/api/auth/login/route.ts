import { NextResponse } from "next/server";
import { authenticateCustomer } from "@/lib/auth/customer";
import { createCustomerSession, requirePreauthCsrf, setSessionCookies } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const ip = clientAddress(request);
  const body = await request.json().catch(() => null) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const limit = await consumeRateLimit({ scope: "customer-login", subject: `${ip}:${email}`, limit: 8, windowSeconds: 900, blockSeconds: 1800 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Invalid email or password" }, { status: 429 });
  const customer = await authenticateCustomer(email, password);
  if (!customer) {
    await writeAuditLog({ eventType: "CUSTOMER_LOGIN", actorType: "ANONYMOUS", outcome: "FAILURE", ip });
    return NextResponse.json({ ok: false, message: "Invalid email or password" }, { status: 401 });
  }
  if (customer.approval_status === "PENDING") {
    return NextResponse.json({
      code: "ACCOUNT_PENDING",
      ok: false,
      message: "Tài khoản đang chờ admin duyệt.",
    }, { status: 403 });
  }
  if (customer.approval_status === "REJECTED") {
    return NextResponse.json({
      code: "ACCOUNT_REJECTED",
      ok: false,
      message: "Yêu cầu đăng ký đã bị từ chối. Vui lòng liên hệ admin.",
    }, { status: 403 });
  }
  if (!customer.is_active) {
    return NextResponse.json({
      code: "ACCOUNT_DISABLED",
      ok: false,
      message: "Tài khoản đang bị tạm khóa. Vui lòng liên hệ admin.",
    }, { status: 403 });
  }
  const session = await createCustomerSession(customer.id);
  await writeAuditLog({ eventType: "CUSTOMER_LOGIN", actorType: "CUSTOMER", actorId: customer.id, outcome: "SUCCESS", ip });
  const response = NextResponse.json({ ok: true });
  setSessionCookies(response, "customer", session.rawToken, session.csrfToken);
  return response;
}
