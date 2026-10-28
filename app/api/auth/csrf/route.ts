import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { setPreauthCsrfCookie } from "@/lib/auth/session";
import { randomToken } from "@/lib/security/crypto";

export async function GET() {
  const existing = (await cookies()).get("preauth_csrf")?.value;
  const token = existing && /^[A-Za-z0-9_-]{32,128}$/.test(existing) ? existing : randomToken();
  const response = NextResponse.json({ ok: true, token }, { headers: { "Cache-Control": "no-store" } });
  setPreauthCsrfCookie(response, token);
  return response;
}
