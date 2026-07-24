import { NextResponse } from "next/server";
import { authenticateAdminPassword } from "@/lib/auth/admin";
import { createAdminSession, requirePreauthCsrf, setSessionCookies } from "@/lib/auth/session";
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
  const limit = await consumeRateLimit({ scope: "admin-login", subject: `${ip}:${email}`, limit: 5, windowSeconds: 900, blockSeconds: 1800 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Invalid credentials" }, { status: 429 });

  const admin = await authenticateAdminPassword(email, password);
  if (!admin || !admin.mfa_enabled) {
    await writeAuditLog({ eventType: "ADMIN_LOGIN", actorType: "ANONYMOUS", outcome: "FAILURE", ip });
    return NextResponse.json({ ok: false, message: "Invalid credentials" }, { status: 401 });
  }

  const session = await createAdminSession(admin, false);
  await writeAuditLog({ eventType: "ADMIN_LOGIN_PASSWORD", actorType: "ADMIN", actorId: admin.id, outcome: "SUCCESS", ip });
  const response = NextResponse.json({ ok: true, mfaRequired: true });
  setSessionCookies(response, "admin", session.rawToken, session.csrfToken);
  return response;
}
