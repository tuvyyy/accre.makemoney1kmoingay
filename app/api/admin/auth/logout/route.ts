import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { database } from "@/lib/database";
import { ADMIN_SESSION_COOKIE, clearSessionCookies, requireCsrf } from "@/lib/auth/session";
import { hashToken } from "@/lib/security/crypto";

export async function POST(request: Request) {
  const blocked = await requireCsrf(request, "admin");
  if (blocked) return blocked;
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (token) await database()`update private.admin_sessions set revoked_at = now() where token_hash = ${hashToken(token)}`;
  const response = NextResponse.json({ ok: true });
  clearSessionCookies(response, "admin");
  return response;
}
