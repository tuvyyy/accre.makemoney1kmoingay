import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { createAdminInventoryIssue } from "@/lib/services/product-inventory-service";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, route: { params: Promise<{ id: string; itemId: string }> }) {
  const blocked = enforceRequestBodyLimit(request, 4 * 1024)
    ?? await requireAdminApi(request, { permission: "catalog.write", mutation: true, reauth: true });
  if (blocked) return blocked;
  const { id, itemId } = await route.params;
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(itemId)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  const body = await request.json().catch(() => null) as {
    issue_type?: unknown;
    reason?: unknown;
  } | null;
  const issueType = body?.issue_type === "WRONG_DELIVERY" ? "WRONG_DELIVERY" : "CREDENTIAL_INVALID";
  const reason = typeof body?.reason === "string" ? body.reason : "";
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  try {
    const result = await createAdminInventoryIssue({
      shopProductId: id,
      inventoryItemId: itemId,
      issueType,
      reason,
      adminId: session.adminId,
      authSessionId: session.sessionId,
      ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.json({
      ok: true,
      duplicate: result.duplicate,
      data: { case_code: result.supportCase.case_code },
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVENTORY_ISSUE_FAILED";
    const messages: Record<string, string> = {
      INVENTORY_ITEM_NOT_FOUND: "Không tìm thấy mục kho.",
      DELIVERED_INVENTORY_ITEM_REQUIRED: "Chỉ có thể báo lỗi cho mục kho đã giao.",
      INVENTORY_ITEM_ORDER_MISSING: "Không tìm thấy đơn đã dùng mục kho này.",
      ORDER_NOT_DELIVERED: "Đơn hiện không còn ở trạng thái đã giao.",
      TARGET_FULFILLMENT_MISSING: "Không tìm thấy lịch sử lần giao cần xử lý.",
      INVENTORY_ISSUE_REASON_REQUIRED: "Hãy nhập lý do rõ ràng.",
      CASE_CREATE_FAILED: "Không thể tạo yêu cầu xử lý lúc này.",
    };
    return NextResponse.json({ ok: false, code, message: messages[code] ?? "Không thể tạo yêu cầu xử lý." }, {
      status: code === "INVENTORY_ITEM_NOT_FOUND" ? 404 : 409,
    });
  }
}
