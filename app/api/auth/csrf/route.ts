import { NextResponse } from "next/server";
import { setPreauthCsrfCookie } from "@/lib/auth/session";
import { randomToken } from "@/lib/security/crypto";

export async function GET() {
  const token = randomToken();
  const response = NextResponse.json({ ok: true, token }, { headers: { "Cache-Control": "no-store" } });
  setPreauthCsrfCookie(response, token);
  return response;
}
