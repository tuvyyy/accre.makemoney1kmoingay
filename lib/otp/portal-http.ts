import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth/session";
import { otpPortalEnabled } from "./portal-policy";
import { portalSessionExists } from "./portal-session";
import { PortalInputError } from "./portal-service";

export const portalHeaders = { "Cache-Control": "no-store" };
export function portalUnavailable() {
  return otpPortalEnabled()
    ? null
    : NextResponse.json(
        { ok: false, message: "Trang chưa được mở." },
        { status: 404, headers: portalHeaders },
      );
}
export function portalError(error: unknown) {
  const input = error instanceof PortalInputError;
  if (!input)
    console.error("OTP portal request failed", {
      code: (error as { code?: string })?.code ?? "UNKNOWN",
    });
  return NextResponse.json(
    {
      ok: false,
      message: input
        ? error.message
        : "Hệ thống đang kết nối lại. Vui lòng thử sau.",
    },
    { status: input ? 400 : 503, headers: portalHeaders },
  );
}
export async function portalIdentity() {
  const session = await getCustomerSession();
  if (
    !session ||
    !(await portalSessionExists(session.customer_id, session.session_id))
  )
    return null;
  return session;
}
