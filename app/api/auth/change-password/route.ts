import { NextResponse } from "next/server";
import { changeCustomerPassword } from "@/lib/auth/customer";
import { createCustomerSession, getCustomerSession, requireCsrf, setSessionCookies } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/security/rate-limit";

export async function POST(request: Request) {
  const blocked = await requireCsrf(request, "customer");
  if (blocked) return blocked;
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });
  const limit = await consumeRateLimit({ scope: "change-password", subject: session.customer_id, limit: 5, windowSeconds: 3600 });
  if (!limit.allowed) return NextResponse.json({ ok: false }, { status: 429 });
  const body = await request.json().catch(() => null) as { currentPassword?: unknown; newPassword?: unknown } | null;
  const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
  const changed = await changeCustomerPassword(session.customer_id, currentPassword, newPassword);
  if (!changed) return NextResponse.json({ ok: false, message: "Unable to change password" }, { status: 401 });
  const rotated = await createCustomerSession(session.customer_id);
  const response = NextResponse.json({ ok: true });
  setSessionCookies(response, "customer", rotated.rawToken, rotated.csrfToken);
  return response;
}
