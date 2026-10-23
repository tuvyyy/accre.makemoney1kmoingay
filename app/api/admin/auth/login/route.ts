import { NextResponse } from "next/server";
import { authenticateAdminPassword } from "@/lib/auth/admin";
import { createAdminSession, requirePreauthCsrf, setSessionCookies } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { isDatabaseUnavailableError } from "@/lib/database";

export async function POST(request: Request) {
  try {
    return await login(request);
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("Admin login database unavailable", { code: (error as { code?: string }).code });
    return NextResponse.json({ ok: false, message: "Hệ thống đăng nhập đang kết nối lại. Bạn thử lại sau vài giây nhé." }, {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
}

async function login(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");
  const body = await request.json().catch(() => null) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const limit = await consumeRateLimit({ scope: "admin-login", subject: `${ip}:${email}`, limit: 5, windowSeconds: 900, blockSeconds: 1800 });
  if (!limit.allowed) {
    await writeAuditLog({
      eventType: "ADMIN_LOGIN_FAILURE", actorType: "ANONYMOUS", outcome: "DENIED",
      ip, userAgent, metadata: { reason: "RATE_LIMITED" },
    });
    return NextResponse.json({ ok: false, message: "Invalid credentials" }, { status: 429 });
  }

  const admin = await authenticateAdminPassword(email, password);
  if (!admin || !admin.mfa_enabled) {
    await writeAuditLog({ eventType: "ADMIN_LOGIN_FAILURE", actorType: "ANONYMOUS", outcome: "FAILURE", ip, userAgent });
    return NextResponse.json({ ok: false, message: "Invalid credentials" }, { status: 401 });
  }

  const session = await createAdminSession(admin, false, { ip, userAgent });
  await writeAuditLog({
    eventType: "ADMIN_LOGIN_SUCCESS", actorType: "ADMIN", actorId: admin.id,
    outcome: "SUCCESS", ip, userAgent, authSessionId: session.sessionId,
    entityType: "ADMIN", entityId: admin.id,
  });
  const response = NextResponse.json({ ok: true, mfaRequired: true });
  setSessionCookies(response, "admin", session.rawToken, session.csrfToken);
  return response;
}
