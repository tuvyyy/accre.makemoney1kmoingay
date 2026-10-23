import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { getOrderByCode } from "@/lib/db/orders";
import { writeAuditLog } from "@/lib/security/audit";
import { withTransaction } from "@/lib/database";
import { encryptDeliveryData } from "@/lib/security/crypto";
import type { FulfillmentJobStatus, Order } from "@/types";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { createOriginalFulfillmentRecord } from "@/lib/services/order-fulfillment-records";
import { getManualDeliveryJobsBlock } from "@/lib/manual-delivery-safety";
import { releaseLocalInventoryForOrder } from "@/lib/services/order-inventory-reservation";
import { scheduleTelegramOrderNotifications } from "@/lib/telegram/order-notifications";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const authError = await requireAdminApi(request, { permission: "orders.write", mutation: true, reauth: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const { code } = await params;
  const order = await getOrderByCode(code, true);
  if (!order || order.status !== "DA_GIAO_HANG") return NextResponse.json({ ok: false, message: "Delivery is unavailable" }, { status: 404 });
  await writeAuditLog({ eventType: "ADMIN_REVEAL_DELIVERY", actorType: "ADMIN", actorId: session?.adminId, orderId: order.id, outcome: "SUCCESS" });
  return NextResponse.json({ ok: true, data: order.delivery_data }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const authError = enforceRequestBodyLimit(request, 16 * 1024)
    ?? await requireAdminApi(request, { permission: "orders.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const { code } = await params;
  const body = await request.json().catch(() => null) as { content?: string } | null;
  const content = body?.content?.trim() ?? "";
  if (!content || content.length > 10_000) {
    return NextResponse.json({ ok: false, message: "Nội dung giao hàng không hợp lệ" }, { status: 400 });
  }

  try {
    await withTransaction(async (tx) => {
      const [order] = await tx<Order[]>`
        select * from private.orders where order_code = ${code} for update
      `;
      if (!order) throw new Error("ORDER_NOT_FOUND");
      if (order.status === "DA_GIAO_HANG") throw new Error("ORDER_ALREADY_DELIVERED");
      const deferredAutomaticOrder = (order.fulfillment_type === "API"
        || order.fulfillment_type === "LOCAL_INVENTORY")
        && (order.status === "DA_THANH_TOAN" || order.status === "DANG_XU_LY" || order.status === "CHO_XU_LY_THU_CONG" || order.status === "LOI_API");
      if (order.fulfillment_type !== "MANUAL" && !deferredAutomaticOrder) throw new Error("MANUAL_ORDER_REQUIRED");
      if (order.status !== "CHO_XU_LY_THU_CONG" && order.status !== "DA_THANH_TOAN" && order.status !== "DANG_XU_LY" && order.status !== "LOI_API") throw new Error("ORDER_NOT_PAID");

      const jobs = await tx<Array<{ id: string; status: FulfillmentJobStatus }>>`
        select id, status from private.fulfillment_jobs
        where order_id = ${order.id}
        for update
      `;
      const deliveryBlock = getManualDeliveryJobsBlock(jobs);
      if (deliveryBlock) throw new Error(deliveryBlock.code);

      await releaseLocalInventoryForOrder(tx, {
        actorType: "ADMIN",
        orderCode: order.order_code,
        orderId: order.id,
        reason: "ADMIN_MANUAL_DELIVERY",
      });

      const encrypted = encryptDeliveryData({ type: "MANUAL_DELIVERY", content });
      await tx`
        update private.orders set status = 'DA_GIAO_HANG',
          delivery_ciphertext = ${encrypted.ciphertext}, delivery_iv = ${encrypted.iv},
          delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion},
          api_result = null, note = null, updated_at = now()
        where id = ${order.id}
      `;
      await tx`
        update private.fulfillment_jobs set status = 'CANCELLED', last_error_code = 'MANUAL_ORDER',
          last_error_safe = 'Manual order delivered by admin', locked_at = null, locked_by = null, updated_at = now()
        where order_id = ${order.id} and status in ('PENDING', 'FAILED_SAFE')
      `;
      await createOriginalFulfillmentRecord(tx, {
        orderId: order.id,
        actorId: session?.adminId ?? null,
        actorType: "ADMIN",
        metadata: { deliveredByAdminId: session?.adminId ?? null, source: "ADMIN_MANUAL" },
      });
      await tx`
        insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
        values (${order.id}, ${order.order_code}, 'MANUAL_DELIVERY_COMPLETED', ${order.status}, 'DA_GIAO_HANG', 'ADMIN', ${tx.json({ adminId: session?.adminId ?? null })})
      `;
      await tx`
        insert into private.audit_logs (event_type, actor_type, actor_id, order_id, outcome, metadata)
        values ('MANUAL_DELIVERY_COMPLETED', 'ADMIN', ${session?.adminId ?? null}, ${order.id}, 'SUCCESS', ${tx.json({ contentLength: content.length })})
      `;
    });
    scheduleTelegramOrderNotifications({ orderCode: code });
    return NextResponse.json({ ok: true, message: "Đã lưu giao hàng. Thông báo Telegram đang được gửi cho khách." });
  } catch (error) {
    const errorCode = error instanceof Error ? error.message : "DELIVERY_FAILED";
    if (errorCode === "ORDER_ALREADY_DELIVERED") {
      scheduleTelegramOrderNotifications({ orderCode: code });
      return NextResponse.json({ ok: true, message: "Đơn đã được giao. Đang kiểm tra thông báo Telegram." });
    }
    const status = errorCode === "ORDER_NOT_FOUND" ? 404
      : errorCode === "ORDER_NOT_PAID" || errorCode === "FULFILLMENT_IN_PROGRESS" || errorCode === "FULFILLMENT_RECONCILIATION_REQUIRED" ? 409
      : 400;
    const message = errorCode === "MANUAL_ORDER_REQUIRED" ? "Đơn này chưa ở trạng thái cho phép giao thủ công"
      : errorCode === "ORDER_NOT_PAID" ? "Đơn chưa được thanh toán"
      : errorCode === "FULFILLMENT_IN_PROGRESS" ? "Nguồn đang xử lý đơn. Chưa thể giao thủ công để tránh giao trùng."
      : errorCode === "FULFILLMENT_RECONCILIATION_REQUIRED" ? "Kết quả giao từ nguồn chưa rõ hoặc đã thành công. Hãy đối soát trước khi giao thủ công."
      : errorCode === "ORDER_NOT_FOUND" ? "Không tìm thấy đơn"
      : "Không thể giao hàng thủ công";
    return NextResponse.json({ ok: false, message }, { status });
  }
}
