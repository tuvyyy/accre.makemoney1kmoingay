import { NextResponse } from "next/server";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { registrationAvailability } from "@/lib/auth/registration-availability";
import { normalizeRegistrationEmail } from "@/lib/auth/registration-email-policy";
import { requireOtpAvailability } from "@/lib/otp/maintenance";
import { normalizePhone, otpPortalEnabled } from "@/lib/otp/portal-policy";
import { portalError, portalHeaders } from "@/lib/otp/portal-http";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";

export async function POST(request: Request) {
  const blocked = (otpPortalEnabled() ? await requireOtpAvailability() : null)
    ?? enforceRequestBodyLimit(request, 2048) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  try {
    const body = await request.json().catch(() => null);
    const phone = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;
    const email = normalizeRegistrationEmail(body?.email);
    if ((!phone && !email) || (body?.phone !== undefined && !phone) || (body?.email !== undefined && !email)) {
      return NextResponse.json({ ok: false, message: "Nhập SĐT hoặc email hợp lệ để kiểm tra." }, { status: 400, headers: portalHeaders });
    }
    const limit = await consumeRateLimit({ scope: "registration-availability", subject: clientAddress(request), limit: 60, windowSeconds: 60 });
    if (!limit.allowed) return NextResponse.json({ ok: false, message: "Bạn kiểm tra quá nhanh. Vui lòng thử lại sau ít giây." }, {
      status: 429, headers: { ...portalHeaders, "Retry-After": String(limit.retryAfter || 60) },
    });
    return NextResponse.json({ ok: true, available: await registrationAvailability(phone, email) }, { headers: portalHeaders });
  } catch (error) { return portalError(error); }
}
