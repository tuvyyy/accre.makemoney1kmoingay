import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth/session";
import { customerEmailStatus } from "@/lib/auth/customer-email";
import { portalError, portalHeaders } from "@/lib/otp/portal-http";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ ok: false }, { status: 401, headers: portalHeaders });
  try {
    const { hasEmail } = await customerEmailStatus(session.customer_id);
    return NextResponse.json({ ok: true, hasEmail }, { headers: portalHeaders });
  } catch (error) {
    return portalError(error, { operation: "customer-email-status" });
  }
}
