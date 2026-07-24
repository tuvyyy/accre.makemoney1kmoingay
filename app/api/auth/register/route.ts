import { NextResponse } from "next/server";
import { registerCustomer } from "@/lib/auth/customer";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 12 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const ip = clientAddress(request);
  const limit = await consumeRateLimit({ scope: "customer-register", subject: ip, limit: 5, windowSeconds: 3600 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Unable to register" }, { status: 429 });
  const body = await request.json().catch(() => null) as { name?: unknown; email?: unknown; password?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (name.length < 2 || name.length > 100 || !email.includes("@")) return NextResponse.json({ ok: false, message: "Unable to register" }, { status: 400 });
  try {
    const customer = await registerCustomer({ name, email, password });
    await writeAuditLog({ eventType: "CUSTOMER_REGISTER", actorType: "CUSTOMER", actorId: customer.id, outcome: "SUCCESS", ip });
    return NextResponse.json({
      ok: true,
      pendingApproval: true,
      message: "Đăng ký thành công. Tài khoản đang chờ admin duyệt.",
    });
  } catch (error) {
    await writeAuditLog({ eventType: "CUSTOMER_REGISTER", actorType: "ANONYMOUS", outcome: "FAILURE", ip });
    return NextResponse.json({ ok: false, message: error instanceof Error && error.message.startsWith("Password") ? error.message : "Unable to register" }, { status: 400 });
  }
}
