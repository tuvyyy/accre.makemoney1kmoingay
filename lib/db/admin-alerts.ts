import "server-only";

import { database, withTransaction, type DatabaseTransaction } from "@/lib/database";
import type { AdminOrderIssueKind } from "@/lib/admin-order-operations";

export type AdminAlertType =
  | "ORDER_ATTENTION"
  | "FULFILLMENT_FAILED"
  | "PAYMENT_LATE"
  | "LOW_STOCK";

export type AdminAlertSeverity = "INFO" | "WARNING" | "CRITICAL";
export type AdminAlertChannel = "TELEGRAM" | "EMAIL";

export type AdminAlertRecipient = {
  channel: AdminAlertChannel;
  recipient: string;
};

export type AdminAlertDelivery = {
  id: string;
  event_id: string;
  channel: AdminAlertChannel;
  recipient: string;
  attempts: number;
  alert_type: AdminAlertType;
  severity: AdminAlertSeverity;
  title: string;
  message: string;
  action_path: string;
  payload: Record<string, unknown>;
};

type OrderAlertCandidate = {
  id: string;
  order_code: string;
  product_name: string;
  fulfillment_type: string;
  payment_review_reason: string | null;
  status: string;
  updated_at: string;
  issue_kind: AdminOrderIssueKind;
  latest_fulfillment_id: string | null;
  latest_fulfillment_status: string | null;
  latest_fulfillment_error: string | null;
  latest_fulfillment_updated_at: string | null;
  pending_payment_event_id: string | null;
};

type StockAlertCandidate = {
  id: string;
  name: string;
  quantity: number | string;
};

type AlertDraft = {
  actionPath: string;
  alertType: AdminAlertType;
  dedupeKey: string;
  message: string;
  orderId?: string;
  payload: Record<string, unknown>;
  severity: AdminAlertSeverity;
  shopProductId?: string;
  title: string;
};

function boundedText(value: unknown, max: number) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function timestampKey(value: string) {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? String(timestamp) : boundedText(value, 40);
}

export function buildOrderAlert(candidate: OrderAlertCandidate): AlertDraft {
  const orderPath = `/admin/orders/${encodeURIComponent(candidate.order_code)}`;
  const product = boundedText(candidate.product_name, 120) || "Sản phẩm chưa rõ";

  if (candidate.issue_kind === "PAYMENT_REVIEW"
    && candidate.payment_review_reason === "LATE_AFTER_CANCELLATION") {
    const incident = candidate.pending_payment_event_id ?? timestampKey(candidate.updated_at);
    return {
      actionPath: orderPath,
      alertType: "PAYMENT_LATE",
      dedupeKey: `payment-late:${candidate.id}:${incident}`,
      message: `Đơn ${candidate.order_code} đã nhận tiền sau khi hết hạn hoặc bị hủy. Hệ thống đang khóa giao hàng. Xử lý: đối soát giao dịch, hoàn tiền thực tế rồi ghi nhận mã hoàn tiền.`,
      orderId: candidate.id,
      payload: { issueKind: candidate.issue_kind, orderCode: candidate.order_code, product },
      severity: "CRITICAL",
      title: "Thanh toán đến trễ cần xử lý",
    };
  }

  if (candidate.issue_kind === "FULFILLMENT_UNKNOWN"
    || candidate.issue_kind === "FULFILLMENT_FAILED") {
    const unknown = candidate.issue_kind === "FULFILLMENT_UNKNOWN";
    const incident = candidate.latest_fulfillment_id ?? timestampKey(candidate.updated_at);
    const safeError = boundedText(candidate.latest_fulfillment_error, 220);
    return {
      actionPath: orderPath,
      alertType: "FULFILLMENT_FAILED",
      dedupeKey: `fulfillment-failed:${candidate.id}:${incident}:${candidate.latest_fulfillment_status ?? candidate.status}`,
      message: unknown
        ? `Đơn ${candidate.order_code} chưa xác định nguồn đã tạo đơn hay chưa${safeError ? `: ${safeError}` : "."} Xử lý: tra mã đơn tại nguồn; không thử lại hoặc giao tay trước khi đối soát.`
        : `Giao đơn ${candidate.order_code} thất bại${safeError ? `: ${safeError}` : "."} Xử lý: kiểm tra kho, sau đó thử lại, đổi nguồn hoặc giao thủ công theo trạng thái được phép.`,
      orderId: candidate.id,
      payload: {
        issueKind: candidate.issue_kind,
        orderCode: candidate.order_code,
        product,
        fulfillmentStatus: candidate.latest_fulfillment_status,
      },
      severity: unknown ? "CRITICAL" : "WARNING",
      title: unknown ? "Kết quả giao hàng chưa xác định" : "Giao hàng thất bại",
    };
  }

  const copy: Record<Exclude<AdminOrderIssueKind, "PAYMENT_REVIEW" | "FULFILLMENT_UNKNOWN" | "FULFILLMENT_FAILED">, {
    message: string;
    severity: AdminAlertSeverity;
    title: string;
  }> = {
    MANUAL_DELIVERY: {
      message: `Đơn ${candidate.order_code} đang chờ bạn chuẩn bị và giao ${product}. Xử lý: kiểm tra đúng sản phẩm/khách nhận, nhập nội dung giao rồi xác nhận đã giao.`,
      severity: "INFO",
      title: "Đơn chờ giao thủ công",
    },
    PAID_WAITING: {
      message: `Đơn ${candidate.order_code} đã nhận tiền nhưng chưa bắt đầu giao ${product}. Xử lý: kiểm tra nguồn đang gắn và bắt đầu giao hàng.`,
      severity: "WARNING",
      title: "Đã nhận tiền, chưa giao hàng",
    },
    PROCESSING_STALLED: {
      message: `Tiến trình giao đơn ${candidate.order_code} đã treo quá 5 phút. Xử lý: mở đơn và kiểm tra job mới nhất; không giao tay khi job vẫn có thể đang chạy.`,
      severity: "WARNING",
      title: "Tiến trình giao hàng bị treo",
    },
  };
  const fallback = {
    message: `Đơn ${candidate.order_code} có thanh toán bất thường cần đối soát trước khi giao hàng.`,
    severity: "CRITICAL" as const,
    title: "Đơn cần đối soát thanh toán",
  };
  const content = candidate.issue_kind === "PAYMENT_REVIEW"
    ? fallback
    : copy[candidate.issue_kind];

  return {
    actionPath: orderPath,
    alertType: "ORDER_ATTENTION",
    dedupeKey: `order-attention:${candidate.id}:${candidate.issue_kind}:${timestampKey(candidate.updated_at)}`,
    message: content.message,
    orderId: candidate.id,
    payload: { issueKind: candidate.issue_kind, orderCode: candidate.order_code, product },
    severity: content.severity,
    title: content.title,
  };
}

async function insertAlert(
  tx: DatabaseTransaction,
  draft: AlertDraft,
  recipients: AdminAlertRecipient[],
) {
  const [event] = await tx<Array<{ id: string }>>`
    insert into private.admin_alert_events (
      alert_type, severity, order_id, shop_product_id, dedupe_key,
      title, message, action_path, payload
    ) values (
      ${draft.alertType}, ${draft.severity}, ${draft.orderId ?? null},
      ${draft.shopProductId ?? null}, ${draft.dedupeKey}, ${draft.title},
      ${draft.message}, ${draft.actionPath}, ${tx.json(draft.payload as never)}
    )
    on conflict (dedupe_key) do nothing
    returning id
  `;
  if (!event) return 0;

  for (const target of recipients) {
    await tx`
      insert into private.admin_alert_deliveries (event_id, channel, recipient)
      values (${event.id}, ${target.channel}, ${target.recipient})
      on conflict (event_id, channel, recipient) do nothing
    `;
  }
  return 1;
}

async function getOrderAlertCandidates(tx: DatabaseTransaction) {
  return tx<OrderAlertCandidate[]>`
    with raw as (
      select target_order.id, target_order.order_code, target_order.product_name,
        target_order.fulfillment_type, target_order.payment_review_reason,
        target_order.status, target_order.updated_at,
        fulfillment.id as latest_fulfillment_id,
        fulfillment.status as latest_fulfillment_status,
        fulfillment.last_error_safe as latest_fulfillment_error,
        fulfillment.updated_at as latest_fulfillment_updated_at,
        payment_event.id as pending_payment_event_id
      from private.orders target_order
      left join lateral (
        select job.id, job.status, job.last_error_safe, job.updated_at
        from private.fulfillment_jobs job
        where job.order_id = target_order.id
        order by job.created_at desc, job.id desc
        limit 1
      ) fulfillment on true
      left join lateral (
        select event.id
        from private.payment_events event
        where event.matched_order_id = target_order.id
          and event.review_status = 'PENDING'
        order by event.created_at desc, event.id desc
        limit 1
      ) payment_event on true
      where target_order.payment_review_required = true
        or target_order.status in (
          'DA_THANH_TOAN', 'DANG_XU_LY', 'DANG_GOI_API', 'LOI_API', 'CHO_XU_LY_THU_CONG'
        )
    )
    select raw.*,
      case
        when payment_review_reason = 'LATE_AFTER_CANCELLATION' then 'PAYMENT_REVIEW'
        when payment_review_reason is not null then 'PAYMENT_REVIEW'
        when latest_fulfillment_status = 'UNKNOWN' then 'FULFILLMENT_UNKNOWN'
        when status = 'LOI_API' or latest_fulfillment_status = 'FAILED_SAFE' then 'FULFILLMENT_FAILED'
        when status in ('CHO_XU_LY_THU_CONG', 'DANG_XU_LY') then 'MANUAL_DELIVERY'
        when status = 'DA_THANH_TOAN' then 'PAID_WAITING'
        when status = 'DANG_GOI_API' and (
          latest_fulfillment_status is null
          or (latest_fulfillment_status in ('PENDING', 'PROCESSING')
            and coalesce(latest_fulfillment_updated_at, updated_at) < now() - interval '5 minutes')
        ) then 'PROCESSING_STALLED'
        else null
      end as issue_kind
    from raw
    where case
      when payment_review_reason is not null then true
      when latest_fulfillment_status in ('UNKNOWN', 'FAILED_SAFE') then true
      when status in ('LOI_API', 'CHO_XU_LY_THU_CONG', 'DANG_XU_LY', 'DA_THANH_TOAN') then true
      when status = 'DANG_GOI_API' and (
        latest_fulfillment_status is null
        or (latest_fulfillment_status in ('PENDING', 'PROCESSING')
          and coalesce(latest_fulfillment_updated_at, updated_at) < now() - interval '5 minutes')
      ) then true
      else false
    end
    order by updated_at
  `;
}

async function getStockAlertCandidates(tx: DatabaseTransaction) {
  return tx<StockAlertCandidate[]>`
    select shop_product.id, shop_product.name,
      case
        when shop_product.fulfillment_mode = 'LOCAL_INVENTORY' then (
          select count(*)::int
          from private.product_inventory_items inventory
          where inventory.shop_product_id = shop_product.id
            and inventory.status = 'AVAILABLE'
        )
        else floor(coalesce(
          provider_product.raw_data->>'stock',
          provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available',
          provider_product.raw_data->>'available'
        )::numeric)::int
      end as quantity
    from public.shop_products shop_product
    join private.provider_products provider_product
      on provider_product.id = shop_product.provider_product_id
    where shop_product.is_active
      and provider_product.is_active
      and provider_product.archived_at is null
      and (
        shop_product.fulfillment_mode = 'LOCAL_INVENTORY'
        or coalesce(
          provider_product.raw_data->>'stock',
          provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available',
          provider_product.raw_data->>'available',
          ''
        ) ~ '^\d+([.]\d+)?$'
      )
    order by shop_product.id
  `;
}

async function observeStockAndMaybeAlert(
  tx: DatabaseTransaction,
  stock: StockAlertCandidate,
  threshold: number,
  recipients: AdminAlertRecipient[],
) {
  const quantity = Math.max(0, Math.floor(Number(stock.quantity)));
  if (!Number.isFinite(quantity)) return 0;
  const low = quantity <= threshold;
  const [previous] = await tx<Array<{
    is_low_stock: boolean;
    last_quantity: number | string;
    low_stock_episode: number | string;
  }>>`
    select is_low_stock, last_quantity, low_stock_episode
    from private.admin_alert_stock_state
    where shop_product_id = ${stock.id}
    for update
  `;

  if (!previous) {
    const episode = low ? 1 : 0;
    await tx`
      insert into private.admin_alert_stock_state (
        shop_product_id, last_quantity, is_low_stock, low_stock_episode
      ) values (${stock.id}, ${quantity}, ${low}, ${episode})
      on conflict (shop_product_id) do nothing
    `;
    if (!low) return 0;
    return insertAlert(tx, {
      actionPath: `/admin/products?q=${encodeURIComponent(boundedText(stock.name, 80))}`,
      alertType: "LOW_STOCK",
      dedupeKey: `low-stock:${stock.id}:${episode}`,
      message: `${boundedText(stock.name, 140)} chỉ còn ${quantity} sản phẩm khả dụng (ngưỡng cảnh báo: ${threshold}). Xử lý: bổ sung kho hoặc ẩn sản phẩm khỏi kênh bán nếu chưa thể nhập thêm.`,
      payload: { productName: boundedText(stock.name, 140), quantity, threshold },
      severity: quantity === 0 ? "CRITICAL" : "WARNING",
      shopProductId: stock.id,
      title: quantity === 0 ? "Sản phẩm đã hết kho" : "Kho sản phẩm sắp hết",
    }, recipients);
  }

  const enteringLowStock = low && !previous.is_low_stock;
  const nextEpisode = Number(previous.low_stock_episode) + (enteringLowStock ? 1 : 0);
  if (!enteringLowStock
    && previous.is_low_stock === low
    && Number(previous.last_quantity) === quantity) return 0;
  await tx`
    update private.admin_alert_stock_state
    set last_quantity = ${quantity}, is_low_stock = ${low},
      low_stock_episode = ${nextEpisode}, observed_at = now()
    where shop_product_id = ${stock.id}
  `;
  if (!enteringLowStock) return 0;

  return insertAlert(tx, {
    actionPath: `/admin/products?q=${encodeURIComponent(boundedText(stock.name, 80))}`,
    alertType: "LOW_STOCK",
    dedupeKey: `low-stock:${stock.id}:${nextEpisode}`,
    message: `${boundedText(stock.name, 140)} chỉ còn ${quantity} sản phẩm khả dụng (ngưỡng cảnh báo: ${threshold}). Xử lý: bổ sung kho hoặc ẩn sản phẩm khỏi kênh bán nếu chưa thể nhập thêm.`,
    payload: { productName: boundedText(stock.name, 140), quantity, threshold },
    severity: quantity === 0 ? "CRITICAL" : "WARNING",
    shopProductId: stock.id,
    title: quantity === 0 ? "Sản phẩm đã hết kho" : "Kho sản phẩm sắp hết",
  }, recipients);
}

export async function detectAndEnqueueAdminAlerts(input: {
  lowStockThreshold: number;
  recipients: AdminAlertRecipient[];
}) {
  if (input.recipients.length === 0) return { eventsCreated: 0, orderEvents: 0, stockEvents: 0 };
  const threshold = Math.max(0, Math.min(100000, Math.floor(input.lowStockThreshold)));

  return withTransaction(async (tx) => {
    const [lock] = await tx<Array<{ acquired: boolean }>>`
      select pg_try_advisory_xact_lock(hashtext('admin:proactive-alert-detection')) as acquired
    `;
    if (!lock?.acquired) return { eventsCreated: 0, orderEvents: 0, stockEvents: 0 };

    let orderEvents = 0;
    const orderCandidates = await getOrderAlertCandidates(tx);
    for (const candidate of orderCandidates) {
      orderEvents += await insertAlert(tx, buildOrderAlert(candidate), input.recipients);
    }

    let stockEvents = 0;
    const stockCandidates = await getStockAlertCandidates(tx);
    for (const candidate of stockCandidates) {
      stockEvents += await observeStockAndMaybeAlert(tx, candidate, threshold, input.recipients);
    }

    return { eventsCreated: orderEvents + stockEvents, orderEvents, stockEvents };
  });
}

export async function claimAdminAlertDeliveries(limit = 25): Promise<AdminAlertDelivery[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  return withTransaction(async (tx) => {
    await tx`
      update private.admin_alert_deliveries
      set status = 'FAILED', locked_at = null,
        last_error = coalesce(last_error, 'Worker lease expired after final attempt')
      where status = 'PROCESSING' and attempts >= 5
        and locked_at < now() - interval '10 minutes'
    `;
    return tx<AdminAlertDelivery[]>`
      with candidates as (
        select delivery.id
        from private.admin_alert_deliveries delivery
        where (
          delivery.status in ('PENDING', 'RETRY')
          and delivery.next_attempt_at <= now()
        ) or (
          delivery.status = 'PROCESSING'
          and delivery.locked_at < now() - interval '10 minutes'
        )
        order by delivery.next_attempt_at, delivery.created_at
        for update skip locked
        limit ${safeLimit}
      ), claimed as (
        update private.admin_alert_deliveries delivery
        set status = 'PROCESSING', attempts = delivery.attempts + 1, locked_at = now()
        from candidates
        where delivery.id = candidates.id and delivery.attempts < 5
        returning delivery.*
      )
      select claimed.id, claimed.event_id, claimed.channel, claimed.recipient,
        claimed.attempts, event.alert_type, event.severity, event.title,
        event.message, event.action_path, event.payload
      from claimed
      join private.admin_alert_events event on event.id = claimed.event_id
      order by claimed.created_at
    `;
  });
}

export async function markAdminAlertSent(deliveryId: string, providerMessageId?: string | null) {
  await database()`
    update private.admin_alert_deliveries
    set status = 'SENT', sent_at = now(), locked_at = null,
      provider_message_id = ${boundedText(providerMessageId, 240) || null}, last_error = null
    where id = ${deliveryId} and status = 'PROCESSING'
  `;
}

export async function retryAdminAlert(deliveryId: string, attempts: number, error: string) {
  const exhausted = attempts >= 5;
  const delaySeconds = Math.min(3600, 30 * (2 ** Math.max(0, attempts - 1)));
  await database()`
    update private.admin_alert_deliveries
    set status = ${exhausted ? "FAILED" : "RETRY"},
      next_attempt_at = now() + (${delaySeconds} * interval '1 second'),
      locked_at = null, last_error = ${boundedText(error, 500) || "Admin alert delivery failed"}
    where id = ${deliveryId} and status = 'PROCESSING'
  `;
}
