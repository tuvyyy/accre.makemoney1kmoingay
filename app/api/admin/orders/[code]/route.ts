import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { validateAdminOrderStatusChange } from "@/lib/admin-order-status";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { withTransaction } from "@/lib/database";
import { getOrderByCode } from "@/lib/db/orders";
import { parseMoneyInput } from "@/lib/money";
import { encryptDeliveryData } from "@/lib/security/crypto";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { writeAuditLog } from "@/lib/security/audit";
import { isWarrantyPolicy } from "@/lib/warranty";
import type { FulfillmentJobStatus, FulfillmentType, Order, OrderStatus } from "@/types";
import { createOriginalFulfillmentRecord } from "@/lib/services/order-fulfillment-records";
import { releaseVoucherForOrderInTransaction } from "@/lib/services/voucher-service";
import { getManualDeliveryJobsBlock } from "@/lib/manual-delivery-safety";
import { scheduleTelegramOrderNotifications } from "@/lib/telegram/order-notifications";
import {
  releaseLocalInventoryForOrder,
  reserveLocalInventoryForOrder,
} from "@/lib/services/order-inventory-reservation";

const CANCEL_PENDING_JOB_STATUSES = new Set<OrderStatus>([
  "DANG_XU_LY",
  "CHO_XU_LY_THU_CONG",
  "LOI_API",
  "DA_GIAO_HANG",
  "DA_HUY",
  "DA_HOAN_TIEN",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type OrderSource = {
  cost_price: number | string;
  external_product_id: string;
  fulfillment_type: FulfillmentType;
  product_name: string;
  provider_code: string;
  provider_id: string;
  provider_product_id: string;
  shop_product_id: string;
};

type LockedFulfillmentJob = {
  id: string;
  metadata: Record<string, unknown> | null;
  provider_order_id: string | null;
  request_started_at: string | null;
  status: FulfillmentJobStatus;
};

type UpdateBody = {
  cost_price?: unknown;
  customer_contact?: unknown;
  customer_name?: unknown;
  customer_note?: unknown;
  delivery_content?: unknown;
  product_name?: unknown;
  reason?: unknown;
  sell_price?: unknown;
  source_provider_id?: unknown;
  source_shop_product_id?: unknown;
  status?: unknown;
  warranty_policy?: unknown;
};

export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const authError = enforceRequestBodyLimit(request, 16 * 1024)
    ?? await requireAdminApi(request, { permission: "orders.write", mutation: true, reauth: true });
  if (authError) return authError;

  const session = await getAdminSession();
  const { code } = await params;
  const body = await request.json().catch(() => null) as UpdateBody | null;
  if (!body) return NextResponse.json({ ok: false, message: "Dữ liệu chỉnh sửa không hợp lệ" }, { status: 400 });

  const customerName = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
  const customerContact = typeof body.customer_contact === "string" ? body.customer_contact.trim() : "";
  const customerNote = typeof body.customer_note === "string" ? body.customer_note.trim() : "";
  const deliveryContent = typeof body.delivery_content === "string" ? body.delivery_content.trim() : "";
  const productName = typeof body.product_name === "string" ? body.product_name.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const sellPrice = parseMoneyInput(body.sell_price);
  const costPrice = parseMoneyInput(body.cost_price);
  const sourceProviderId = typeof body.source_provider_id === "string" && body.source_provider_id.trim() ? body.source_provider_id.trim() : null;
  const sourceShopProductId = typeof body.source_shop_product_id === "string" && body.source_shop_product_id.trim() ? body.source_shop_product_id.trim() : null;
  const warrantyPolicy = body.warranty_policy == null || body.warranty_policy === ""
    ? null
    : isWarrantyPolicy(body.warranty_policy) ? body.warranty_policy : undefined;
  const requestedStatus = typeof body.status === "string" ? body.status as OrderStatus : null;

  if (customerName.length < 2 || customerName.length > 100 || customerContact.length > 100) {
    return NextResponse.json({ ok: false, message: "Thông tin khách hàng không hợp lệ" }, { status: 400 });
  }
  if (productName.length < 2 || productName.length > 200 || customerNote.length > 500) {
    return NextResponse.json({ ok: false, message: "Tên sản phẩm hoặc ghi chú không hợp lệ" }, { status: 400 });
  }
  if (deliveryContent.length > 10_000) {
    return NextResponse.json({ ok: false, message: "Nội dung giao hàng không được vượt quá 10.000 ký tự" }, { status: 400 });
  }
  if ((sourceProviderId && !UUID_PATTERN.test(sourceProviderId)) || (sourceShopProductId && !UUID_PATTERN.test(sourceShopProductId))) {
    return NextResponse.json({ ok: false, message: "Kho hoặc sản phẩm nguồn không hợp lệ" }, { status: 400 });
  }
  if (sellPrice == null || sellPrice <= 0 || sellPrice > 1_000_000_000 || costPrice == null || costPrice < 0 || costPrice > 1_000_000_000) {
    return NextResponse.json({ ok: false, message: "Giá bán hoặc giá vốn không hợp lệ" }, { status: 400 });
  }
  if (warrantyPolicy === undefined || reason.length < 3 || reason.length > 300) {
    return NextResponse.json({ ok: false, message: "Bảo hành hoặc lý do chỉnh sửa không hợp lệ" }, { status: 400 });
  }

  try {
    await withTransaction(async (tx) => {
      const [order] = await tx<Order[]>`
        select * from private.orders where order_code = ${code} for update
      `;
      if (!order) throw new Error("ORDER_NOT_FOUND");

      const sourceChangeRequested = Boolean(sourceShopProductId && sourceShopProductId !== order.shop_product_id);
      if (sourceChangeRequested && ["DANG_GOI_API", "DA_GIAO_HANG", "DA_HUY", "DA_HOAN_TIEN"].includes(order.status)) {
        throw new Error("SOURCE_ORDER_FINALIZED");
      }
      if (sourceChangeRequested && requestedStatus && requestedStatus !== order.status) {
        throw new Error("SOURCE_STATUS_CHANGE_CONFLICT");
      }
      if (order.status === "DA_GIAO_HANG" && sourceChangeRequested) throw new Error("DELIVERED_SOURCE_IMMUTABLE");
      if (order.status === "DA_GIAO_HANG" && warrantyPolicy !== order.warranty_policy_snapshot) {
        throw new Error("DELIVERED_WARRANTY_IMMUTABLE");
      }
      if (sourceProviderId !== order.provider_id && !sourceShopProductId) throw new Error("SOURCE_PRODUCT_REQUIRED");
      if (sourceProviderId !== order.provider_id && sourceShopProductId === order.shop_product_id) throw new Error("SOURCE_PROVIDER_MISMATCH");
      let nextSource: OrderSource | null = null;
      if (sourceChangeRequested) {
        [nextSource] = await tx<OrderSource[]>`
          select sp.id as shop_product_id, sp.name as product_name,
            pp.id as provider_product_id, pp.provider_id, pp.external_product_id, pp.cost_price,
            case when sp.fulfillment_mode = 'LOCAL_INVENTORY' then 'LOCAL_INVENTORY'
              else p.code end as provider_code,
            coalesce(
              sp.fulfillment_mode,
              case when p.type = 'MANUAL' or coalesce(pp.raw_data->>'fulfillment_type', 'API') = 'MANUAL'
                then 'MANUAL' else 'API' end
            ) as fulfillment_type
          from public.shop_products sp
          join private.provider_products pp on pp.id = sp.provider_product_id
          join private.providers p on p.id = pp.provider_id
          where sp.id = ${sourceShopProductId}
            and sp.is_active = true
            and (
              (sp.fulfillment_mode = 'LOCAL_INVENTORY' and exists (
                select 1 from private.product_inventory_items inventory
                where inventory.shop_product_id = sp.id and inventory.status = 'AVAILABLE'
              ))
              or (
                sp.fulfillment_mode is distinct from 'LOCAL_INVENTORY'
                and pp.is_active = true and pp.archived_at is null
                and p.is_active = true and p.archived_at is null
                and (not (pp.raw_data ? 'stock') or coalesce((pp.raw_data->>'stock')::numeric, 0) > 0)
              )
            )
          for update of sp, pp, p
        `;
        if (!nextSource) throw new Error("SOURCE_PRODUCT_UNAVAILABLE");
        if (sourceProviderId && nextSource.provider_id !== sourceProviderId) throw new Error("SOURCE_PROVIDER_MISMATCH");
      }

      const orderIsPaid = order.payment_status === "PAID" && Boolean(order.paid_at);
      const paymentHoldExpired = order.payment_expires_at
        ? new Date(order.payment_expires_at).getTime() <= Date.now()
        : false;
      if (sourceChangeRequested && !orderIsPaid && paymentHoldExpired) {
        throw new Error("SOURCE_PAYMENT_HOLD_EXPIRED");
      }
      const nextStatus = sourceChangeRequested && nextSource
        ? orderIsPaid
          ? nextSource.fulfillment_type === "MANUAL" ? "CHO_XU_LY_THU_CONG" : "DA_THANH_TOAN"
          : "CHO_THANH_TOAN"
        : requestedStatus ?? order.status;
      const statusValidationError = validateAdminOrderStatusChange(order, nextStatus, {
        hasDelivery: Boolean(order.delivery_ciphertext || deliveryContent),
      });
      if (statusValidationError) throw new Error(statusValidationError);

      let lockedJobs: LockedFulfillmentJob[] = [];
      if (nextStatus !== order.status || sourceChangeRequested) {
        lockedJobs = await tx<LockedFulfillmentJob[]>`
          select id, status, provider_order_id, request_started_at, metadata
          from private.fulfillment_jobs
          where order_id = ${order.id}
          for update
        `;
        if (lockedJobs.some((job) => job.status === "PROCESSING")) throw new Error("FULFILLMENT_IN_PROGRESS");
        if (nextStatus !== order.status) {
          const statusChangeBlock = getManualDeliveryJobsBlock(lockedJobs);
          if (statusChangeBlock) throw new Error(statusChangeBlock.code);
        }
        if (nextStatus === "DA_GIAO_HANG" && order.status !== "DA_GIAO_HANG") {
          const deliveryBlock = getManualDeliveryJobsBlock(lockedJobs);
          if (deliveryBlock) throw new Error(deliveryBlock.code);
        }
        const sourceHasSideEffects = lockedJobs.some((job) =>
          job.status === "SUCCESS"
          || job.status === "UNKNOWN"
          || (job.status === "PENDING" && Boolean(job.provider_order_id || job.request_started_at || job.metadata?.providerCheckpoint)),
        );
        if (sourceChangeRequested && sourceHasSideEffects) {
          throw new Error("SOURCE_REVIEW_REQUIRED");
        }
      }

      let releasedInventoryItemId: string | null = null;
      let reservedInventoryItemId: string | null = null;
      if (sourceChangeRequested && nextSource) {
        const released = await releaseLocalInventoryForOrder(tx, {
          actorType: "ADMIN",
          orderCode: order.order_code,
          orderId: order.id,
          reason: "ADMIN_SOURCE_CHANGED",
        });
        releasedInventoryItemId = released?.id ?? null;
        if (nextSource.fulfillment_type === "LOCAL_INVENTORY") {
          const reserved = await reserveLocalInventoryForOrder(tx, {
            actorType: "ADMIN",
            orderCode: order.order_code,
            orderId: order.id,
            shopProductId: nextSource.shop_product_id,
          });
          reservedInventoryItemId = reserved.id;
        }
      }

      const nextProductName = nextSource && productName === order.product_name ? nextSource.product_name : productName;
      const nextCostPrice = nextSource ? Number(nextSource.cost_price) * (order.quantity ?? 1) : costPrice;

      const encryptedDelivery = nextStatus === "DA_GIAO_HANG" && deliveryContent
        ? encryptDeliveryData({ type: "MANUAL_DELIVERY", content: deliveryContent })
        : null;

      const changedFields = [
        customerName !== order.customer_name ? "customer_name" : null,
        customerContact !== order.customer_contact ? "customer_contact" : null,
        customerNote !== (order.customer_note ?? "") ? "customer_note" : null,
        nextProductName !== order.product_name ? "product_name" : null,
        sellPrice !== Number(order.sell_price) ? "sell_price" : null,
        nextCostPrice !== Number(order.cost_price) ? "cost_price" : null,
        warrantyPolicy !== order.warranty_policy_snapshot ? "warranty_policy_snapshot" : null,
        nextStatus !== order.status ? "status" : null,
        encryptedDelivery ? "delivery_content" : null,
        sourceChangeRequested ? "order_source" : null,
      ].filter((field): field is string => Boolean(field));

      if (changedFields.length === 0) throw new Error("NO_CHANGES");

      const nextPaymentStatus = nextStatus === "DA_HOAN_TIEN" ? "REFUNDED" : order.payment_status;
      const nextPaymentReviewRequired = Boolean(
        order.payment_review_required && nextStatus !== "DA_HOAN_TIEN",
      );
      await tx`
        update private.orders set
          customer_name = ${customerName}, customer_contact = ${customerContact},
          customer_note = ${customerNote || null}, product_name = ${nextProductName},
          sell_price = ${sellPrice}, cost_price = ${nextCostPrice},
          shop_product_id = ${nextSource?.shop_product_id ?? order.shop_product_id},
          provider_product_id = ${nextSource?.provider_product_id ?? order.provider_product_id},
          provider_id = ${nextSource?.provider_id ?? order.provider_id},
          external_product_id = ${nextSource?.external_product_id ?? order.external_product_id},
          fulfillment_type = ${nextSource?.fulfillment_type ?? order.fulfillment_type},
          warranty_policy_snapshot = ${warrantyPolicy}, status = ${nextStatus},
          payment_status = ${nextPaymentStatus}, payment_review_required = ${nextPaymentReviewRequired}, updated_at = now()
        where id = ${order.id}
      `;

      if (nextStatus === "DA_HUY" && order.status !== "DA_HUY" && order.voucher_id) {
        const voucherTransition = await releaseVoucherForOrderInTransaction(tx, order.id);
        if (!voucherTransition?.ok) {
          throw new Error(`VOUCHER_RELEASE_FAILED:${voucherTransition?.errorCode ?? "RESERVATION_NOT_FOUND"}`);
        }
      }

      if (!sourceChangeRequested
        && nextStatus !== order.status
        && (nextStatus === "DA_HUY" || nextStatus === "DA_HOAN_TIEN" || nextStatus === "DA_GIAO_HANG")) {
        await releaseLocalInventoryForOrder(tx, {
          actorType: "ADMIN",
          orderCode: order.order_code,
          orderId: order.id,
          reason: `ADMIN_STATUS_${nextStatus}`,
        });
      }

      if (nextSource) {
        await tx`
          update private.fulfillment_jobs set
            status = 'CANCELLED',
            locked_at = null, locked_by = null,
            last_error_code = 'ADMIN_SOURCE_CHANGED',
            last_error_safe = 'Admin changed the fulfillment source; this job remains as source history.',
            metadata = coalesce(metadata, '{}'::jsonb) || ${tx.json({
              changedAt: new Date().toISOString(),
              changedBy: session?.adminId ?? null,
              changedToProviderCode: nextSource.provider_code,
            })},
            updated_at = now()
          where order_id = ${order.id} and status in ('PENDING', 'FAILED_SAFE')
        `;
        if (orderIsPaid && nextSource.fulfillment_type !== "MANUAL") {
          await tx`
            insert into private.fulfillment_jobs (
              order_id, order_code, provider_code, idempotency_key,
              status, attempts, max_attempts, metadata
            ) values (
              ${order.id}, ${order.order_code}, ${nextSource.provider_code},
              ${`fulfillment:${order.id}:source:${randomUUID()}`},
              'PENDING', 0, 3, ${tx.json({
                changedBy: session?.adminId ?? null,
                sourceChangedAt: new Date().toISOString(),
                sourceShopProductId: nextSource.shop_product_id,
              })}
            )
          `;
        }
      }

      if (encryptedDelivery) {
        await tx`
          update private.orders set
            delivery_ciphertext = ${encryptedDelivery.ciphertext},
            delivery_iv = ${encryptedDelivery.iv},
            delivery_auth_tag = ${encryptedDelivery.authTag},
            delivery_key_version = ${encryptedDelivery.keyVersion},
            api_result = null, note = null, updated_at = now()
          where id = ${order.id}
        `;
      }

      if (nextStatus === "DA_GIAO_HANG" && order.status !== "DA_GIAO_HANG") {
        await createOriginalFulfillmentRecord(tx, {
          orderId: order.id,
          actorId: session?.adminId ?? null,
          actorType: "ADMIN",
          metadata: { deliveredByAdminId: session?.adminId ?? null, source: "ADMIN_ORDER_UPDATE" },
        });
      }

      if (nextStatus !== order.status && CANCEL_PENDING_JOB_STATUSES.has(nextStatus)) {
        await tx`
          update private.fulfillment_jobs set status = 'CANCELLED', locked_at = null, locked_by = null,
            last_error_code = ${nextStatus}, last_error_safe = ${nextStatus === "DA_HOAN_TIEN" ? "Order refunded by admin" : "Order moved to manual management by admin"},
            updated_at = now()
          where order_id = ${order.id} and status in ('PENDING', 'FAILED_SAFE')
        `;
      }

      const financialChange = sellPrice !== Number(order.sell_price) || nextCostPrice !== Number(order.cost_price);
      await tx`
        insert into private.order_events (order_id, order_code, action, old_status, new_status, note, actor, metadata)
        values (${order.id}, ${order.order_code}, 'ADMIN_ORDER_UPDATED', ${order.status}, ${nextStatus}, ${reason}, 'ADMIN',
          ${tx.json({
            adminId: session?.adminId ?? null,
            changedFields,
            financialChange,
            oldFinancials: financialChange ? { costPrice: Number(order.cost_price), sellPrice: Number(order.sell_price) } : null,
            newFinancials: financialChange ? { costPrice: nextCostPrice, sellPrice } : null,
            oldSource: sourceChangeRequested ? { providerId: order.provider_id, providerProductId: order.provider_product_id, shopProductId: order.shop_product_id } : null,
            newSource: nextSource ? { providerId: nextSource.provider_id, providerProductId: nextSource.provider_product_id, shopProductId: nextSource.shop_product_id } : null,
            inventoryHold: sourceChangeRequested ? { releasedInventoryItemId, reservedInventoryItemId } : null,
            revenueEffect: nextStatus === "DA_GIAO_HANG" ? "INCLUDED" : "EXCLUDED",
            deliveryContentUpdated: Boolean(encryptedDelivery),
          })})
      `;
      const safeBefore = {
        status: order.status,
        productName: order.product_name,
        sellPrice: Number(order.sell_price),
        costPrice: Number(order.cost_price),
        warrantyPolicy: order.warranty_policy_snapshot,
        providerId: order.provider_id,
        shopProductId: order.shop_product_id,
      };
      const safeAfter = {
        status: nextStatus,
        productName: nextProductName,
        sellPrice,
        costPrice: nextCostPrice,
        warrantyPolicy,
        providerId: nextSource?.provider_id ?? order.provider_id,
        shopProductId: nextSource?.shop_product_id ?? order.shop_product_id,
      };
      await writeAuditLog({
        eventType: "ADMIN_ORDER_UPDATED", actorType: "ADMIN", actorId: session?.adminId,
        authSessionId: session?.sessionId, orderId: order.id, outcome: "SUCCESS",
        ip: clientAddress(request), userAgent: request.headers.get("user-agent"),
        entityType: "ORDER", entityId: order.id,
        metadata: { changedFields, before: safeBefore, after: safeAfter, reason }, sql: tx,
      });
      if (nextStatus !== order.status) {
        await writeAuditLog({
          eventType: "ORDER_STATUS_CHANGED", actorType: "ADMIN", actorId: session?.adminId,
          authSessionId: session?.sessionId, orderId: order.id, outcome: "SUCCESS",
          entityType: "ORDER", entityId: order.id,
          metadata: { changedFields: ["status"], before: { status: order.status }, after: { status: nextStatus }, reason }, sql: tx,
        });
      }
      if (encryptedDelivery) {
        await writeAuditLog({
          eventType: "MANUAL_DELIVERY", actorType: "ADMIN", actorId: session?.adminId,
          authSessionId: session?.sessionId, orderId: order.id, outcome: "SUCCESS",
          entityType: "ORDER", entityId: order.id, metadata: { deliveryContentUpdated: true }, sql: tx,
        });
      }
    });

    scheduleTelegramOrderNotifications({ orderCode: code });
    return NextResponse.json({ data: await getOrderByCode(code), ok: true });
  } catch (error) {
    const errorCode = error instanceof Error ? error.message : "UPDATE_FAILED";
    const messages: Record<string, string> = {
      DELIVERED_SOURCE_IMMUTABLE: "Nguồn thực tế của đơn đã giao không thể thay đổi.",
      DELIVERED_WARRANTY_IMMUTABLE: "Chính sách bảo hành của đơn đã giao không thể thay đổi.",
      DELIVERY_REQUIRED: "Muốn chuyển sang Đã giao hàng, hãy nhập tài khoản, link hoặc nội dung đã giao cho khách.",
      DELIVERED_ORDER_FINALIZED: "Đơn đã giao chỉ có thể giữ nguyên hoặc ghi nhận Đã hoàn tiền.",
      FULFILLMENT_IN_PROGRESS: "Kho đang xử lý đơn. Chờ xử lý xong hoặc đối soát trước khi đổi trạng thái.",
      FULFILLMENT_RECONCILIATION_REQUIRED: "Kết quả giao từ nguồn chưa rõ hoặc đã thành công; hãy đối soát trước khi giao thủ công.",
      INVALID_STATUS: "Trạng thái đơn không hợp lệ",
      NO_CHANGES: "Chưa có thông tin nào thay đổi",
      ORDER_NOT_PAID: "Đơn chưa nhận tiền nên chưa thể chuyển sang trạng thái xử lý hoặc giao hàng",
      ORDER_FINALIZED: "Đơn đã hủy hoặc hoàn tiền không thể mở lại",
      ORDER_NOT_FOUND: "Không tìm thấy đơn hàng",
      PAYMENT_REVIEW_MUST_USE_QUEUE: "Khoản tiền bất thường phải được xử lý tại trang Thanh toán và kèm mã hoàn tiền.",
      PAID_ORDER_MUST_REFUND: "Đơn đã nhận tiền phải dùng thao tác Hoàn tiền riêng, không dùng Đã hủy.",
      REFUND_MUST_USE_WORKFLOW: "Hoàn tiền phải dùng thao tác Hoàn tiền riêng và nhập mã giao dịch hoàn.",
      SOURCE_PRODUCT_REQUIRED: "Hãy chọn sản phẩm tương ứng trong kho mới",
      SOURCE_PRODUCT_UNAVAILABLE: "Sản phẩm nguồn mới đang hết hàng, bị khóa hoặc không tồn tại",
      SOURCE_PROVIDER_MISMATCH: "Sản phẩm đã chọn không thuộc kho mới",
      SOURCE_ORDER_FINALIZED: "Đơn đang giao, đã giao hoặc đã kết thúc nên không thể đổi nguồn.",
      SOURCE_PAYMENT_HOLD_EXPIRED: "Đơn đã hết thời gian thanh toán; hãy để hệ thống hủy và trả kho thay vì đổi nguồn.",
      SOURCE_REVIEW_REQUIRED: "Đơn đã có kết quả giao hàng hoặc kết quả kho chưa rõ; phải đối soát trước khi đổi kho",
      SOURCE_STATUS_CHANGE_CONFLICT: "Hãy đổi nguồn riêng; trạng thái phù hợp sẽ được hệ thống cập nhật tự động.",
      LOCAL_INVENTORY_OUT_OF_STOCK: "Kho nội bộ mới vừa hết hàng; nguồn cũ vẫn được giữ nguyên.",
      STATUS_RESERVED: "Trạng thái Đang giao tự động chỉ do hệ thống quản lý",
      UNPAID_ORDER_CANNOT_REFUND: "Đơn chưa nhận tiền nên không thể ghi nhận hoàn tiền",
    };
    const status = errorCode === "ORDER_NOT_FOUND" ? 404 : errorCode === "NO_CHANGES" ? 400 : 409;
    return NextResponse.json({ ok: false, message: messages[errorCode] ?? "Không thể cập nhật đơn hàng" }, { status });
  }
}
