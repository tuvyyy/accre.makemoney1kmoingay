import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { database } from "@/lib/database";
import { ADMIN_SESSION_COOKIE, clearSessionCookies, getAdminSession, requireCsrf } from "@/lib/auth/session";
import { hashToken } from "@/lib/security/crypto";
import { writeAuditLog } from "@/lib/security/audit";
import { clientAddress } from "@/lib/security/request";

export async function POST(request: Request) {
  const blocked = await requireCsrf(request, "admin");
  if (blocked) return blocked;
  const session = await getAdminSession();
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (token) await database()`update private.admin_sessions set revoked_at = now() where token_hash = ${hashToken(token)}`;
  if (session) {
    await writeAuditLog({
      eventType: "ADMIN_LOGOUT", actorType: "ADMIN", actorId: session.adminId,
      outcome: "SUCCESS", authSessionId: session.sessionId, ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"), entityType: "ADMIN", entityId: session.adminId,
    });
  }
  const response = NextResponse.json({ ok: true });
  clearSessionCookies(response, "admin");
  return response;
}
