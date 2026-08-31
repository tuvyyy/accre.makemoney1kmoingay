import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { enqueueTelegramBroadcast } from "@/lib/db/telegram-notifications";
import { enforceRequestBodyLimit } from "@/lib/security/request";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function optionalChannelId() {
  const value = process.env.TELEGRAM_CHANNEL_ID?.trim();
  if (!value || !/^-?\d{5,20}$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export async function POST(request: Request) {
  const authError = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "marketing.write", mutation: true });
  if (authError) return authError;

  const session = await getAdminSession();
  const body = await request.json().catch(() => null) as {
    audience?: string;
    message?: string;
    shopProductId?: string | null;
    includeChannel?: boolean;
  } | null;
  const audience = body?.audience;
  const message = body?.message
    ?.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim() ?? "";

  if (!audience || !["ALL", "ENABLED", "PRODUCT"].includes(audience)) {
    return NextResponse.json({ ok: false, message: "Nhóm người nhận không hợp lệ." }, { status: 400 });
  }
  if (!message || message.length > 3500) {
    return NextResponse.json({ ok: false, message: "Nội dung phải từ 1 đến 3.500 ký tự." }, { status: 400 });
  }
  if (audience === "PRODUCT" && !UUID.test(body?.shopProductId ?? "")) {
    return NextResponse.json({ ok: false, message: "Vui lòng chọn sản phẩm." }, { status: 400 });
  }

  const result = await enqueueTelegramBroadcast({
    audience: audience as "ALL" | "ENABLED" | "PRODUCT",
    message,
    shopProductId: audience === "PRODUCT" ? body?.shopProductId : null,
    channelId: body?.includeChannel ? optionalChannelId() : null,
    adminId: session?.adminId ?? null,
  });
  return NextResponse.json({
    ok: true,
    message: `Đã đưa ${result.recipientCount} lượt gửi vào hàng đợi.`,
    data: result,
  });
}
