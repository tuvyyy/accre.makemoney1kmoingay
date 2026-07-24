import { NextResponse } from "next/server";
import { authenticateAdminPassword, verifyAdminTotp } from "@/lib/auth/admin";
import { getAdminSession, requireCsrf, rotateAdminSession, setSessionCookies } from "@/lib/auth/session";
import { database } from "@/lib/database";
import { enforceRequestBodyLimit } from "@/lib/security/request";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requireCsrf(request, "admin");
  if (blocked) return blocked;
  const session = await getAdminSession();
  if (!session || !session.mfaVerified) return NextResponse.json({ ok: false }, { status: 401 });
  const body = await request.json().catch(() => null) as { password?: unknown; token?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";
  const token = typeof body?.token === "string" ? body.token : "";
  const admin = await authenticateAdminPassword(session.email, password);
  if (!admin || !verifyAdminTotp(admin, token)) return NextResponse.json({ ok: false, message: "Re-authentication failed" }, { status: 401 });
  await database()`update private.admin_sessions set last_reauthenticated_at = now() where id = ${session.sessionId}`;
  const rotated = await rotateAdminSession(session.sessionId, true);
  const response = NextResponse.json({ ok: true });
  setSessionCookies(response, "admin", rotated.rawToken, rotated.csrfToken);
  return response;
}
