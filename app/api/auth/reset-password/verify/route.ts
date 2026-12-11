import { NextResponse } from "next/server";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { requireOtpAvailability } from "@/lib/otp/maintenance";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
import { portalError, portalHeaders } from "@/lib/otp/portal-http";
import { verifyPasswordResetCode } from "@/lib/auth/password-reset";
import { passwordResetToken } from "@/lib/auth/password-reset-policy";

// Checks the emailed code before the password step opens. The code is not consumed;
// /api/auth/reset-password re-checks it when the new password is submitted.
export async function POST(request: Request) {
  const portal = otpPortalEnabled();
  const blocked = (portal ? await requireOtpAvailability() : null)
    ?? enforceRequestBodyLimit(request, 4 * 1024)
    ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  // Same bucket as the confirm route so the two endpoints share one guess budget.
  const limit = await consumeRateLimit({
    scope: "password-reset-confirm-ip",
    subject: clientAddress(request),
    limit: 15,
    windowSeconds: 900,
    blockSeconds: 1800,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, message: "Thử quá nhiều lần. Vui lòng thử lại sau." },
      { status: 429, headers: { ...portalHeaders, "Retry-After": String(limit.retryAfter || 60) } },
    );
  }
  try {
    const body = await request.json().catch(() => null);
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    await verifyPasswordResetCode({ code, token: passwordResetToken(request) });
    return NextResponse.json({ ok: true, message: "Mã đúng. Chọn mật khẩu mới nhé." }, { headers: portalHeaders });
  } catch (error) {
    return portalError(error);
  }
}
