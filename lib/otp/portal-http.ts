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
export function portalError(error: unknown, context: { admin?: boolean; operation?: string } = {}) {
  const input = error instanceof PortalInputError;
  const rawCode = (error as { code?: unknown })?.code;
  const code = typeof rawCode === "string" && /^[A-Z0-9_]{1,40}$/.test(rawCode) ? rawCode : "UNKNOWN";
  const schemaMismatch = code === "42703" || code === "42P01";
  const permissionDenied = code === "42501";
  const message = error instanceof Error ? error.message : "";
  const columnMatch = code === "42703"
    ? message.match(/column (?:"([a-zA-Z_][a-zA-Z0-9_.]*)"|([a-zA-Z_][a-zA-Z0-9_.]*)) does not exist/)
    : null;
  if (!input)
    console.error("OTP portal request failed", {
      code,
      ...(context.operation ? { operation: context.operation } : {}),
      ...(columnMatch ? { column: columnMatch[1] || columnMatch[2] } : {}),
    });
  return NextResponse.json(
    {
      ok: false,
      ...(!input && (schemaMismatch || permissionDenied) ? { error: schemaMismatch ? "OTP_SCHEMA_MISMATCH" : "OTP_DATABASE_PERMISSION_DENIED" } : {}),
      message: input
        ? error.message
        : schemaMismatch
          ? context.admin
            ? "Cấu trúc dữ liệu OTP chưa đồng bộ với ứng dụng. Cần cập nhật database để sử dụng chức năng này."
            : "Chức năng OTP chưa hoàn tất cấu hình. Vui lòng liên hệ shop."
          : permissionDenied
            ? context.admin
              ? "Kết nối database chưa có đủ quyền truy cập dữ liệu OTP. Cần kiểm tra quyền của tài khoản kết nối."
              : "Chức năng OTP chưa sẵn sàng. Vui lòng liên hệ shop."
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
