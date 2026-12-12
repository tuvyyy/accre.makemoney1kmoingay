import { NextResponse } from "next/server";
import { listCustomerGrants } from "@/lib/otp/portal-service";
import { withCustomerPlans } from "@/lib/chatgpt-monitor/customer-plan";
import { requireOtpAvailability } from "@/lib/otp/maintenance";
import {
  portalError,
  portalHeaders,
  portalIdentity,
  portalUnavailable,
} from "@/lib/otp/portal-http";

export const dynamic = "force-dynamic";
export async function GET() {
  const maintenance = await requireOtpAvailability();
  if (maintenance) return maintenance;
  const unavailable = portalUnavailable();
  if (unavailable) return unavailable;
  try {
    const session = await portalIdentity();
    if (!session)
      return NextResponse.json(
        {
          ok: false,
          error: "LOGIN_REQUIRED",
          message: "Vui lòng đăng nhập để lấy OTP.",
        },
        { status: 401, headers: portalHeaders },
      );
    return NextResponse.json(
      {
        ok: true,
        name: session.name,
        grants: await withCustomerPlans(await listCustomerGrants(session.customer_id)),
      },
      { headers: portalHeaders },
    );
  } catch (error) {
    return portalError(error);
  }
}
