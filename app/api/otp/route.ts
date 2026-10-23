import { NextResponse } from "next/server";
import { requestPublicOtp } from "@/lib/otp/authorization";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { isDatabaseUnavailableError } from "@/lib/database";
import { requireCsrf } from "@/lib/auth/session";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { portalError, portalHeaders, portalIdentity } from "@/lib/otp/portal-http";
import { requestPortalOtp } from "@/lib/otp/portal-service";
import { requireOtpAvailability } from "@/lib/otp/maintenance";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const maintenance = await requireOtpAvailability();
  if (maintenance) return maintenance;
  const sizeFailure = enforceRequestBodyLimit(request, 10_000);
  if (sizeFailure) return sizeFailure;
  if (otpPortalEnabled()) {
    try {
      const session=await portalIdentity();
      if(!session) return NextResponse.json({ok:false,error:"LOGIN_REQUIRED",message:"Vui lòng đăng nhập để lấy OTP."},{status:401,headers:portalHeaders});
      const blocked=await requireCsrf(request,"customer"); if(blocked) return blocked;
      const body=await request.json().catch(()=>null);
      const result=await requestPortalOtp(session.customer_id,session.session_id,body?.email);
      return NextResponse.json(result,{status:result.ok?200:result.status,headers:portalHeaders});
    } catch(error) {return portalError(error);}
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_INPUT", message: "Dữ liệu gửi lên không hợp lệ." },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "Pragma": "no-cache",
        },
      },
    );
  }

  const rawEmail = (body as { email?: unknown })?.email;
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");

  let result;
  try {
    result = await requestPublicOtp({ rawEmail, context: { ip, userAgent } });
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.error("Public OTP database unavailable", { code: (error as { code?: string }).code });
    return NextResponse.json({ ok: false, error: "SERVICE_UNAVAILABLE", message: "Hệ thống lấy mã đang kết nối lại. Bạn thử lại sau vài giây nhé." }, {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        message: result.message,
        retryAfter: result.retryAfter,
      },
      {
        status: result.status,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "Pragma": "no-cache",
        },
      },
    );
  }

  return NextResponse.json(
    {
      code: result.code,
      secondsRemaining: result.secondsRemaining,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Pragma": "no-cache",
      },
    },
  );
}
