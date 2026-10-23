import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminSupportCaseDetail } from "@/lib/db/support-cases";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import {
  createAndExecuteSupportCaseReplacement,
  createLocalInventorySupportCaseReplacement,
} from "@/lib/services/support-case-replacement-service";
import { supportCaseErrorResponse } from "@/lib/support-case-http";
import { scheduleTelegramOrderNotifications } from "@/lib/telegram/order-notifications";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const authError = enforceRequestBodyLimit(request, 4 * 1024)
    ?? await requireAdminApi(request, { permission: "support.write", mutation: true, reauth: true });
  if (authError) return authError;
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  const body = await request.json().catch(() => null) as {
    source_type?: unknown;
    provider_product_id?: unknown;
    selection_strategy?: unknown;
    inventory_item_id?: unknown;
    reason?: unknown;
  } | null;
  const { caseCode } = await params;
  try {
    const admin = {
      actorId: session.adminId,
      authSessionId: session.sessionId,
      ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
    };
    const sourceType = body?.source_type === "LOCAL_INVENTORY" ? "LOCAL_INVENTORY" : "API_PROVIDER";
    let result;
    if (sourceType === "LOCAL_INVENTORY") {
      const selectionStrategy = body?.selection_strategy === "SPECIFIC" ? "SPECIFIC" : "AUTO";
      const inventoryItemId = typeof body?.inventory_item_id === "string" ? body.inventory_item_id : null;
      const reason = typeof body?.reason === "string" ? body.reason : "";
      if (selectionStrategy === "SPECIFIC" && (!inventoryItemId || !UUID.test(inventoryItemId))) {
        return NextResponse.json({ ok: false, message: "Mục kho được chọn không hợp lệ." }, { status: 400 });
      }
      result = await createLocalInventorySupportCaseReplacement({
        caseCode,
        selectionStrategy,
        inventoryItemId,
        reason,
        admin,
      });
      if (result.outOfStock) {
        return NextResponse.json({
          ok: false,
          code: "LOCAL_INVENTORY_OUT_OF_STOCK",
          message: "Kho nội bộ không còn sản phẩm khả dụng. Đơn và dữ liệu giao hiện tại chưa bị thay đổi.",
        }, { status: 409 });
      }
    } else {
      const providerProductId = typeof body?.provider_product_id === "string" ? body.provider_product_id : "";
      if (!UUID.test(providerProductId)) {
        return NextResponse.json({ ok: false, message: "Sản phẩm nguồn không hợp lệ." }, { status: 400 });
      }
      result = await createAndExecuteSupportCaseReplacement({ caseCode, providerProductId, admin });
    }
    if (result.replacement?.order_id) scheduleTelegramOrderNotifications({ orderId: result.replacement.order_id });
    return NextResponse.json({ ok: true, duplicate: result.duplicate, data: await getAdminSupportCaseDetail(caseCode) });
  } catch (error) {
    return supportCaseErrorResponse(error, true);
  }
}
