import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAccountById, updateAccount, deleteAccount } from "@/lib/otp/account-service";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { MonitorInputError } from "@/lib/chatgpt-monitor/import";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdminApi(request, { permission: "dashboard.read" });
  if (authError) return authError;

  const { id } = await props.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ ok: false, message: "Invalid ID format" }, { status: 400 });
  }

  const account = await getAccountById(id);
  if (!account) {
    return NextResponse.json({ ok: false, message: "Account not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, account });
}

export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const blocked = enforceRequestBodyLimit(request, 16 * 1024)
    ?? await requireAdminApi(request, { permission: "catalog.write", mutation: true });
  if (blocked) return blocked;

  const { id } = await props.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ ok: false, message: "Invalid ID format" }, { status: 400 });
  }

  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ ok: false, message: "Dữ liệu không hợp lệ." }, { status: 400 });
    const updated = await updateAccount(id, body);
    if (!updated) return NextResponse.json({ ok: false, message: "Không tìm thấy tài khoản." }, { status: 404 });
    return NextResponse.json({ ok: true, checkQueued: typeof body.chatgptPassword === "string" && body.chatgptPassword.length > 0 });
  } catch (err) {
    // Never return driver errors or their parameters when saving login credentials.
    if (err instanceof MonitorInputError || err instanceof SyntaxError) {
      return NextResponse.json({ ok: false, message: err instanceof MonitorInputError ? err.message : "Dữ liệu không hợp lệ." }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, message: "Chưa lưu được tài khoản. Vui lòng thử lại." },
      { status: 503 },
    );
  }
}

export async function DELETE(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdminApi(request, { permission: "dashboard.read", mutation: true });
  if (authError) return authError;

  const { id } = await props.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ ok: false, message: "Invalid ID format" }, { status: 400 });
  }

  try {
    const deleted = await deleteAccount(id);
    if (!deleted) {
      return NextResponse.json({ ok: false, message: "Account not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Failed to delete account" },
      { status: 400 },
    );
  }
}
