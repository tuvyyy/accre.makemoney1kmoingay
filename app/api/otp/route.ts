import { NextResponse } from "next/server";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { requireCsrf } from "@/lib/auth/session";
import {
  portalError,
  portalHeaders,
  portalIdentity,
} from "@/lib/otp/portal-http";
import { requestPortalOtp } from "@/lib/otp/portal-service";
import { requireOtpAvailability } from "@/lib/otp/maintenance";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const maintenance = await requireOtpAvailability();
  if (maintenance) return maintenance;
  const sizeFailure = enforceRequestBodyLimit(request, 10_000);
  if (sizeFailure) return sizeFailure;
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
    const blocked = await requireCsrf(request, "customer");
    if (blocked) return blocked;
    const body = await request.json().catch(() => null);
    const result = await requestPortalOtp(
      session.customer_id,
      session.session_id,
      body?.email,
    );
    return NextResponse.json(result, {
      status: result.ok ? 200 : result.status,
      headers: portalHeaders,
    });
  } catch (error) {
    return portalError(error);
  }
}
