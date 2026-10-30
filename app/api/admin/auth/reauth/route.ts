import { NextResponse } from "next/server";
import { authenticateAdminPassword, verifyAdminTotp } from "@/lib/auth/admin";
import { getAdminSession, requireCsrf, rotateAdminSession, setSessionCookies } from "@/lib/auth/session";
import { database } from "@/lib/database";
import { enforceRequestBodyLimit } from "@/lib/security/request";

export async function POST(request: Request) {
  const tooLarge = enforceRequestBodyLimit(request, 8 * 1024);
  if (tooLarge) return tooLarge;
  const session = await getAdminSession();
  if (!session || !session.mfaVerified) return NextResponse.json({ ok: false, code: "ADMIN_SESSION_EXPIRED", message: "Phiên đăng nhập admin đã hết hạn. Vui lòng đăng nhập lại." }, { status: 401 });
  const blocked = await requireCsrf(request, "admin");
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as { password?: unknown; token?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";
  const token = typeof body?.token === "string" ? body.token : "";
  if (!password || !/^\d{6}$/.test(token)) return NextResponse.json({ ok: false, code: "REAUTH_FAILED", message: "Nhập mật khẩu admin và mã xác thực 6 chữ số." }, { status: 400 });
  const admin = await authenticateAdminPassword(session.email, password);
  if (!admin || !verifyAdminTotp(admin, token)) return NextResponse.json({ ok: false, code: "REAUTH_FAILED", message: "Mật khẩu admin hoặc mã xác thực chưa đúng. Vui lòng thử lại." }, { status: 401 });
  await database()`update private.admin_sessions set last_reauthenticated_at = now() where id = ${session.sessionId}`;
  const rotated = await rotateAdminSession(session.sessionId, true);
  const response = NextResponse.json({ ok: true });
  setSessionCookies(response, "admin", rotated.rawToken, rotated.csrfToken);
  return response;
}
