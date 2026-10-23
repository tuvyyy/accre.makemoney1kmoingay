import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { clearSessionCookies, getCustomerSession, requireCsrf } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { clientAddress } from "@/lib/security/request";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { recordPortalEvent } from "@/lib/otp/portal-service";

export async function POST(request: Request) {
  const session = await getCustomerSession();
  if (!session) {
    const response = NextResponse.json({ ok: true });
    clearSessionCookies(response, "customer");
    return response;
  }
  const blocked = await requireCsrf(request, "customer");
  if (blocked) return blocked;
  await database()`update private.customer_sessions set revoked_at = now() where id = ${session.session_id} and revoked_at is null`;
  if (otpPortalEnabled()) await recordPortalEvent(session.customer_id, session.session_id, "WEB_LOGOUT", "SUCCESS");
  await writeAuditLog({
    eventType: "CUSTOMER_LOGOUT", actorType: "CUSTOMER", actorId: session.customer_id,
    outcome: "SUCCESS", authSessionId: session.session_id, ip: clientAddress(request),
    userAgent: request.headers.get("user-agent"), entityType: "CUSTOMER", entityId: session.customer_id,
  });
  const response = NextResponse.json({ ok: true });
  clearSessionCookies(response, "customer");
  return response;
}
