import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import {
  getProductInventoryPage,
  importProductInventory,
} from "@/lib/services/product-inventory-service";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { scheduleTelegramStockNotifications } from "@/lib/telegram/stock-notifications";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = await requireAdminApi(request, { permission: "catalog.read" });
  if (blocked) return blocked;
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ ok: false, message: "Mã sản phẩm không hợp lệ" }, { status: 400 });
  }
  const params = new URL(request.url).searchParams;
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  const pageSize = Number.parseInt(params.get("page_size") ?? "30", 10);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    return NextResponse.json({ ok: false, message: "Phân trang không hợp lệ" }, { status: 400 });
  }
  const data = await getProductInventoryPage({
    shopProductId: id,
    page,
    pageSize,
    search: params.get("q"),
    status: params.get("status"),
  });
  return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = enforceRequestBodyLimit(request, 256 * 1024)
    ?? await requireAdminApi(request, { permission: "catalog.write", mutation: true });
  if (blocked) return blocked;
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ ok: false, message: "Mã sản phẩm không hợp lệ" }, { status: 400 });
  }
  const body = await request.json().catch(() => null) as { content?: unknown } | null;
  if (typeof body?.content !== "string" || !body.content.trim()) {
    return NextResponse.json({ ok: false, message: "Chưa có dữ liệu nhập kho" }, { status: 400 });
  }
  const session = await getAdminSession();
  try {
    const data = await importProductInventory({
      shopProductId: id,
      content: body.content,
      adminId: session?.adminId,
      authSessionId: session?.sessionId,
      ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
    });
    if (data.imported > 0) scheduleTelegramStockNotifications(id);
    return NextResponse.json({ ok: true, data }, { status: data.imported > 0 ? 201 : 400 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "IMPORT_FAILED";
    const status = code === "PRODUCT_NOT_FOUND" ? 404 : code === "LOCAL_INVENTORY_MODE_REQUIRED" ? 409 : 500;
    const message = code === "LOCAL_INVENTORY_MODE_REQUIRED"
      ? "Hãy lưu cách giao hàng là kho tài khoản trước khi nhập."
      : code === "PRODUCT_NOT_FOUND" ? "Không tìm thấy sản phẩm" : "Không thể nhập kho";
    return NextResponse.json({ ok: false, message }, { status });
  }
}
