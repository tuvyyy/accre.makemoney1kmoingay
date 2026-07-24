import { NextResponse } from "next/server";
import { database } from "@/lib/database";
import { clearSessionCookies, getCustomerSession, requireCsrf } from "@/lib/auth/session";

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
  const response = NextResponse.json({ ok: true });
  clearSessionCookies(response, "customer");
  return response;
}
