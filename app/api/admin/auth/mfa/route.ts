import { NextResponse } from "next/server";
import { getAdminAuthRow, verifyAdminTotp } from "@/lib/auth/admin";
import { getAdminSession, requireCsrf, rotateAdminSession, setSessionCookies } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 4 * 1024) ?? await requireCsrf(request, "admin");
  if (blocked) return blocked;
  const session = await getAdminSession();
  if (!session || session.mfaVerified) return NextResponse.json({ ok: false }, { status: 401 });
  const body = await request.json().catch(() => null) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  const admin = await getAdminAuthRow(session.adminId);
  const valid = admin ? verifyAdminTotp(admin, token) : false;
  await writeAuditLog({ eventType: "ADMIN_MFA", actorType: "ADMIN", actorId: session.adminId, outcome: valid ? "SUCCESS" : "FAILURE", ip: clientAddress(request) });
  if (!valid) return NextResponse.json({ ok: false, message: "Invalid verification code" }, { status: 401 });
  const rotated = await rotateAdminSession(session.sessionId, true);
  const response = NextResponse.json({ ok: true });
  setSessionCookies(response, "admin", rotated.rawToken, rotated.csrfToken);
  return response;
}
