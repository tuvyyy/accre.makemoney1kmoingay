import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { enforceRequestBodyLimit, enforceSameOrigin } from "@/lib/security/request";
import { getOtpSheet, saveSheetAccount, saveSheetGrant, deleteSheetGrant, revealSheetSecret, SheetInputError } from "@/lib/otp/sheet-service";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const blocked = await requireAdminApi(request, { permission: "customers.read" });
  if (blocked) return blocked;
  try { return NextResponse.json({ ok: true, data: await getOtpSheet() }, { headers }); }
  catch { return NextResponse.json({ ok: false, message: "Chưa tải được bảng quản lý. Vui lòng thử lại sau." }, { status: 503, headers }); }
}

export async function POST(request: Request) {
  const invalid = enforceRequestBodyLimit(request, 16_384) ?? enforceSameOrigin(request);
  if (invalid) return invalid;
  const body = await request.json().catch(() => null);
  if (!body || !["SAVE_ACCOUNT", "SAVE_GRANT", "DELETE_GRANT", "REVEAL"].includes(body.action)) return NextResponse.json({ ok: false, message: "Thao tác không hợp lệ." }, { status: 400, headers });
  const blocked = await requireAdminApi(request, { permission: ["SAVE_GRANT", "DELETE_GRANT"].includes(body.action) ? "customers.write" : "settings.write", mutation: true, reauth: body.action === "REVEAL" });
  if (blocked) return blocked;
  try {
    if (body.action === "REVEAL") return NextResponse.json({ ok: true, value: await revealSheetSecret(body) }, { headers });
    const id = body.action === "DELETE_GRANT" ? await deleteSheetGrant(body)
      : body.action === "SAVE_ACCOUNT" ? await saveSheetAccount(body) : await saveSheetGrant(body);
    return NextResponse.json({ ok: true, id, data: await getOtpSheet() }, { headers });
  } catch (error) {
    const pgCode = (error as { code?: string })?.code;
    const duplicate = pgCode === "23505";
    if (!(error instanceof SheetInputError) && !duplicate) {
      console.error("OTP sheet action failed:", body.action, pgCode ?? "", error instanceof Error ? error.message : "Unknown error");
    }
    return NextResponse.json({ ok: false, message: error instanceof SheetInputError ? error.message : duplicate ? "Email đã tồn tại hoặc khách này đã được gắn với acc. Sửa dòng đang có thay vì thêm trùng." : "Chưa lưu được thay đổi. Thử tải lại bảng." }, { status: error instanceof SheetInputError || duplicate ? 400 : 503, headers });
  }
}
