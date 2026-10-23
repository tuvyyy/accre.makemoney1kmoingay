import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { scheduleTelegramStockNotifications } from "@/lib/telegram/stock-notifications";
import {
  deleteProductInventoryItem,
  getProductInventoryItemDetail,
  setProductInventoryItemEnabled,
  updateProductInventoryItem,
} from "@/lib/services/product-inventory-service";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validIds(id: string, itemId: string) {
  return UUID_PATTERN.test(id) && UUID_PATTERN.test(itemId);
}

function inventoryError(error: unknown) {
  const code = error instanceof Error ? error.message : "INVENTORY_ITEM_FAILED";
  const baseCode = code.split(":")[0];
  const messages: Record<string, string> = {
    INVENTORY_ITEM_NOT_FOUND: "Không tìm thấy mục kho.",
    INVENTORY_ITEM_IMMUTABLE: "Hàng đang giữ hoặc đã giao không thể chỉnh sửa.",
    INVENTORY_ITEM_CHANGED: "Mục kho vừa thay đổi. Hãy tải lại và thử lại.",
    INVENTORY_ITEM_DELETE_FORBIDDEN: "Chỉ có thể xóa hàng sẵn sàng hoặc đang tạm khóa.",
    INVENTORY_ITEM_REFERENCED: "Mục kho đã có lịch sử liên quan nên không thể xóa.",
    AVAILABLE_INVENTORY_ITEM_REQUIRED: "Chỉ có thể tạm khóa hàng đang sẵn sàng.",
    DISABLED_INVENTORY_ITEM_REQUIRED: "Chỉ có thể mở lại hàng đang tạm khóa.",
  };
  const message = baseCode === "INVENTORY_CREDENTIAL_INVALID"
    ? code.slice(code.indexOf(":") + 1)
    : messages[baseCode] ?? "Không thể cập nhật mục kho.";
  const status = baseCode === "INVENTORY_ITEM_NOT_FOUND" ? 404
    : baseCode === "INVENTORY_CREDENTIAL_INVALID" ? 400 : 409;
  return NextResponse.json({ ok: false, code: baseCode, message }, { status });
}

async function context(request: Request) {
  const session = await getAdminSession();
  return {
    adminId: session?.adminId,
    authSessionId: session?.sessionId,
    ip: clientAddress(request),
    userAgent: request.headers.get("user-agent"),
  };
}

export async function GET(request: Request, route: { params: Promise<{ id: string; itemId: string }> }) {
  const blocked = await requireAdminApi(request, { permission: "catalog.read" });
  if (blocked) return blocked;
  const { id, itemId } = await route.params;
  if (!validIds(id, itemId)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  const data = await getProductInventoryItemDetail({ shopProductId: id, inventoryItemId: itemId });
  if (!data) return NextResponse.json({ ok: false, message: "Không tìm thấy mục kho" }, { status: 404 });
  return NextResponse.json({ ok: true, data }, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function PATCH(request: Request, route: { params: Promise<{ id: string; itemId: string }> }) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "catalog.write", mutation: true });
  if (blocked) return blocked;
  const { id, itemId } = await route.params;
  if (!validIds(id, itemId)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  const body = await request.json().catch(() => null) as {
    action?: unknown;
    content?: unknown;
  } | null;
  const action = body?.action;
  if (action !== "DISABLE" && action !== "ENABLE" && action !== "UPDATE") {
    return NextResponse.json({ ok: false, message: "Thao tác không hợp lệ" }, { status: 400 });
  }
  if (action === "UPDATE") {
    const reauth = await requireAdminApi(request, { permission: "catalog.write", mutation: true, reauth: true });
    if (reauth) return reauth;
    if (typeof body?.content !== "string" || !body.content.trim()) {
      return NextResponse.json({ ok: false, message: "Chưa nhập dữ liệu tài khoản mới" }, { status: 400 });
    }
  }
  try {
    const actor = await context(request);
    const data = action === "UPDATE"
      ? await updateProductInventoryItem({
        shopProductId: id, inventoryItemId: itemId, content: body!.content as string, ...actor,
      })
      : await setProductInventoryItemEnabled({
        shopProductId: id, inventoryItemId: itemId, enabled: action === "ENABLE", ...actor,
      });
    if (action === "ENABLE" || action === "DISABLE") scheduleTelegramStockNotifications(id);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return inventoryError(error);
  }
}

export async function DELETE(request: Request, route: { params: Promise<{ id: string; itemId: string }> }) {
  const blocked = await requireAdminApi(request, { permission: "catalog.write", mutation: true, reauth: true });
  if (blocked) return blocked;
  const { id, itemId } = await route.params;
  if (!validIds(id, itemId)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  try {
    await deleteProductInventoryItem({
      shopProductId: id, inventoryItemId: itemId, ...await context(request),
    });
    scheduleTelegramStockNotifications(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return inventoryError(error);
  }
}
