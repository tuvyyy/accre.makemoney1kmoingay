import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/security/crypto";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import {
  acknowledgePendingGoogleSheetEdits,
  GoogleSheetSyncInputError,
  parseGoogleSheetSyncPayload,
  saveGoogleSheetStagingSnapshot,
} from "@/lib/otp/google-sheet-sync";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function requireGoogleSheetSyncSecret(request: Request) {
  const configuredSecret = process.env.GOOGLE_SHEETS_SYNC_SECRET?.trim() ?? "";
  if (configuredSecret.length < 16) {
    return NextResponse.json(
      { ok: false, message: "Chưa cấu hình GOOGLE_SHEETS_SYNC_SECRET (tối thiểu 16 ký tự) trên server." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : null;
  if (!safeEqual(token, configuredSecret)) {
    return NextResponse.json(
      { ok: false, message: "Khóa xác thực đồng bộ Google Sheets không hợp lệ." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  return null;
}

export async function POST(request: Request) {
  const blocked =
    enforceRequestBodyLimit(request, 512 * 1024) ??
    requireGoogleSheetSyncSecret(request);
  if (blocked) return blocked;

  try {
    const rawBody = await request.json().catch(() => null);
    if (
      rawBody &&
      typeof rawBody === "object" &&
      !Array.isArray(rawBody) &&
      (rawBody as { action?: unknown }).action === "ACK_EDITS"
    ) {
      const rawIds = (rawBody as { editIds?: unknown }).editIds;
      const editIds = Array.isArray(rawIds)
        ? rawIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        : [];
      const acknowledged = await acknowledgePendingGoogleSheetEdits(editIds);
      return NextResponse.json({ ok: true, acknowledged }, { headers: NO_STORE_HEADERS });
    }

    const payload = parseGoogleSheetSyncPayload(rawBody);
    // Isolated staging mode: saves into /admin/otp/google-sheet without modifying
    // live /admin/otp or active customer OTP grants until admin explicitly applies.
    const staged = await saveGoogleSheetStagingSnapshot(payload, {
      ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json(
      {
        ok: true,
        staged,
        resolvedPhones: staged.resolvedPhones,
        pendingEdits: staged.pendingEdits,
        message: `Đã đẩy ${staged.accountsStaged} acc SHARE (${staged.totalGrantRows} dòng khách) vào tab Sheet đồng bộ trên web. Bảng quản lý cũ và quyền OTP của khách vẫn giữ nguyên.`,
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
    console.error("Google Sheets OTP staging failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { ok: false, message: "Lỗi máy chủ khi lưu dữ liệu từ Google Sheets." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
