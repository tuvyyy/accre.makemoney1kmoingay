import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import {
  applyGoogleSheetStagingToLive,
  getGoogleSheetStagingView,
  GoogleSheetSyncInputError,
} from "@/lib/otp/google-sheet-sync";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const blocked = await requireAdminApi(request, { permission: "customers.write" });
  if (blocked) return blocked;
  const data = await getGoogleSheetStagingView();
  return NextResponse.json({ ok: true, data }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  const blocked =
    enforceRequestBodyLimit(request, 16 * 1024) ??
    await requireAdminApi(request, { permission: "customers.write", mutation: true });
  if (blocked) return blocked;

  try {
    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      accountEmail?: unknown;
      revokeMissingGrants?: unknown;
    } | null;
    const action = typeof body?.action === "string" ? body.action : "";
    if (action !== "APPLY_ALL" && action !== "APPLY_ONE") {
      return NextResponse.json(
        { ok: false, message: "Thao tác không hợp lệ." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const session = await getAdminSession();
    const actorId = session && !isDevAdminAuthBypassEnabled() ? session.adminId : null;
    const accountEmail =
      action === "APPLY_ONE" && typeof body?.accountEmail === "string"
        ? body.accountEmail.trim()
        : null;

    if (action === "APPLY_ONE" && !accountEmail) {
      return NextResponse.json(
        { ok: false, message: "Thiếu email tài khoản cần áp dụng." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const summary = await applyGoogleSheetStagingToLive({
      accountEmail,
      revokeMissingGrants: body?.revokeMissingGrants === true,
      actorId,
      ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
    });
    const data = await getGoogleSheetStagingView();

    return NextResponse.json(
      {
        ok: true,
        summary,
        data,
        message: `Đã áp dụng ${summary.accountsCreated + summary.accountsUpdated} acc và ${summary.grantsSynced} gói khách lên bảng chính.`,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof GoogleSheetSyncInputError) {
      return NextResponse.json(
        { ok: false, message: error.message },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    console.error("Apply Google Sheet staging failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { ok: false, message: "Không thể áp dụng dữ liệu lên bảng chính." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
