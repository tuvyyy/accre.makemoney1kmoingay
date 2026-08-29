import "server-only";
import type { CreatePaymentLinkResponse, Webhook, WebhookData } from "@payos/node";
import { database, withTransaction } from "@/lib/database";
import { env } from "@/lib/env";
import { getPayOSClient } from "@/lib/payments/payos-client";
import { getProviderFulfillmentBlock, type ProviderFulfillmentState } from "@/lib/services/provider-fulfillment-readiness";
import type { FulfillmentJob, Order } from "@/types";
import { writeAuditLog } from "@/lib/security/audit";
import { writeActivityEvent } from "@/lib/tracking/events";
import {
  redeemVoucherForOrderInTransaction,
  releaseVoucherForOrderInTransaction,
} from "@/lib/services/voucher-service";

export const PAYOS_PAYMENT_TTL_SECONDS = 180;

export type PublicPayOSPaymentInfo = {
  checkoutUrl: string; qrCode: string | null; orderCode: number;
  amount: number; paymentLinkId: string | null;
  bankCode?: string | null; accountNumber?: string | null;
  accountName?: string | null; description?: string;
};

function toNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function appUrl() { return env.appUrl.replace(/\/+$/, "") || "http://localhost:3000"; }
function shortDescription(order: Order) { return order.order_code.length <= 25 ? order.order_code : `DH${order.order_code.replace(/[^0-9A-Z]/gi, "").slice(-12)}`; }
function payosOrderCodeFromNow() { return Date.now() * 100 + Math.floor(Math.random() * 100); }
export function generatePayOSOrderCode() { return payosOrderCodeFromNow(); }

function paymentInfoFromOrder(order: Order): PublicPayOSPaymentInfo | null {
  if (!order.payos_checkout_url || !order.payos_order_code) return null;
  return {
    amount: toNumber(order.sell_price), checkoutUrl: order.payos_checkout_url,
    orderCode: toNumber(order.payos_order_code), paymentLinkId: order.payos_payment_link_id ?? null,
    qrCode: order.payos_qr_code ?? null, bankCode: order.payos_bank_code ?? null,
    accountNumber: order.payos_account_number ?? null, accountName: order.payos_account_name ?? null,
    description: order.payos_description ?? order.payment_content,
  };
}

export async function createPayOSPaymentForOrder(orderCode: string): Promise<PublicPayOSPaymentInfo> {
  if (env.paymentProvider && env.paymentProvider.toUpperCase() !== "PAYOS") throw new Error("PAYMENT_PROVIDER is not PAYOS");
  const [order] = await database()<Order[]>`select * from private.orders where order_code = ${orderCode} limit 1`;
  if (!order) throw new Error("Order not found");
  const existing = paymentInfoFromOrder(order);
  if (existing) return existing;
  if (order.status !== "CHO_THANH_TOAN") throw new Error("Order is not awaiting payment");

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payosOrderCode = generatePayOSOrderCode();
    const amount = Math.round(toNumber(order.sell_price));
    const baseUrl = appUrl();
    const paymentLink: CreatePaymentLinkResponse = await getPayOSClient().paymentRequests.create({
      orderCode: payosOrderCode,
      amount,
      description: shortDescription(order),
      items: [{ name: order.product_name.slice(0, 120), price: amount, quantity: 1 }],
      returnUrl: `${baseUrl}/order/${encodeURIComponent(order.order_code)}`,
      cancelUrl: `${baseUrl}/order/${encodeURIComponent(order.order_code)}/payment?cancelled=1`,
    });
    try {
      const [updated] = await database()<Order[]>`
        update private.orders set payment_provider = 'PAYOS', payment_status = 'PENDING',
          payos_order_code = ${payosOrderCode}, payos_checkout_url = ${paymentLink.checkoutUrl},
          payos_qr_code = ${paymentLink.qrCode ?? null}, payos_payment_link_id = ${paymentLink.paymentLinkId ?? null},
          payos_bank_code = ${paymentLink.bin ?? null}, payos_account_number = ${paymentLink.accountNumber ?? null},
          payos_account_name = ${paymentLink.accountName ?? null}, payos_description = ${paymentLink.description ?? shortDescription(order)},
          payment_expires_at = now() + (${PAYOS_PAYMENT_TTL_SECONDS} * interval '1 second'),
          updated_at = now()
        where id = ${order.id} and status = 'CHO_THANH_TOAN' and payos_order_code is null
        returning *
      `;
      if (!updated) {
        const [current] = await database()<Order[]>`select * from private.orders where id = ${order.id}`;
        const concurrent = current && paymentInfoFromOrder(current);
        if (concurrent) return concurrent;
        throw new Error("Order changed while creating payment link");
      }
      return {
        amount, checkoutUrl: paymentLink.checkoutUrl, orderCode: payosOrderCode,
        paymentLinkId: paymentLink.paymentLinkId ?? null, qrCode: paymentLink.qrCode ?? null,
        bankCode: paymentLink.bin ?? null, accountNumber: paymentLink.accountNumber ?? null,
        accountName: paymentLink.accountName ?? null,
        description: paymentLink.description ?? shortDescription(order),
      };
    } catch (error) {
      if ((error as { code?: string }).code !== "23505" || attempt === 2) throw error;
    }
  }
  throw new Error("Could not allocate payOS order code");
}

export async function verifyPayOSWebhook(payload: unknown): Promise<WebhookData> {
  return getPayOSClient().webhooks.verify(payload as Webhook);
}

function paymentDeadlinePassed(order: Order) {
  if (!order.payment_expires_at) return false;
  const deadline = new Date(order.payment_expires_at).getTime();
  return Number.isFinite(deadline) && deadline <= Date.now();
}

async function markExpiredPayOSOrder(orderCode: string) {
  return withTransaction(async (tx) => {
    const [order] = await tx<Order[]>`
      select * from private.orders where order_code = ${orderCode} for update
    `;
    if (!order) throw new Error("Order not found");
    if (order.status !== "CHO_THANH_TOAN" || order.payment_status === "PAID") {
      return { ok: true, status: order.status, message: "Order is no longer awaiting payment" };
    }
    if (!paymentDeadlinePassed(order)) {
      return { ok: true, status: "PENDING", message: "Payment link is still active" };
    }

    await tx`
      update private.orders
      set status = 'DA_HUY', payment_status = 'CANCELLED', updated_at = now()
      where id = ${order.id}
    `;
    if (order.voucher_id) {
      const voucherTransition = await releaseVoucherForOrderInTransaction(tx, order.id);
      if (!voucherTransition?.ok) {
        throw new Error(`VOUCHER_RELEASE_FAILED:${voucherTransition?.errorCode ?? "RESERVATION_NOT_FOUND"}`);
      }
    }
    await tx`
      insert into private.order_events (
        order_id, order_code, action, old_status, new_status, note, actor, metadata
      ) values (
        ${order.id}, ${order.order_code}, 'PAYMENT_LINK_EXPIRED', 'CHO_THANH_TOAN',
        'DA_HUY', 'PayOS QR expired after 3 minutes without payment', 'SYSTEM',
        ${tx.json({ paymentProvider: "PAYOS", ttlSeconds: PAYOS_PAYMENT_TTL_SECONDS })}
      )
    `;
    await writeAuditLog({
      eventType: "PAYMENT_LINK_EXPIRED",
      actorType: "SYSTEM",
      orderId: order.id,
      outcome: "SUCCESS",
      visitorId: order.visitor_id,
      visitorSessionId: order.visitor_session_id,
      entityType: "ORDER",
      entityId: order.id,
      metadata: { provider: "PAYOS", ttlSeconds: PAYOS_PAYMENT_TTL_SECONDS },
      sql: tx,
    });
    return { ok: true, status: "EXPIRED", message: "Payment link expired and order was cancelled" };
  });
}

export async function reconcilePayOSPaymentForOrder(orderCode: string) {
  const [order] = await database()<Order[]>`
    select * from private.orders where order_code = ${orderCode} limit 1
  `;
  if (!order) throw new Error("Order not found");
  if (order.status !== "CHO_THANH_TOAN") return { ok: true, status: order.status, message: "Order is no longer awaiting payment" };
  if (!order.payos_order_code) return { ok: true, status: "PENDING", message: "Payment link is not ready" };

  let payment = await getPayOSClient().paymentRequests.get(order.payos_order_code);
  if (payment.status !== "PAID" && paymentDeadlinePassed(order)) {
    const terminalUnpaidStatuses = new Set(["CANCELLED", "EXPIRED", "FAILED"]);
    if (payment.status === "PENDING") {
      try {
        payment = await getPayOSClient().paymentRequests.cancel(
          order.payos_order_code,
          "Hết thời hạn thanh toán 3 phút",
        );
      } catch {
        // A payment can arrive between the authoritative GET and cancellation.
        // Read PayOS once more and never cancel locally unless PayOS confirms a
        // terminal unpaid state.
        payment = await getPayOSClient().paymentRequests.get(order.payos_order_code);
      }
    }
    if (payment.status === "PAID") {
      // Continue below so a payment racing the deadline is still fulfilled.
    } else if (terminalUnpaidStatuses.has(payment.status)) {
      return markExpiredPayOSOrder(order.order_code);
    }
  }
  if (payment.status !== "PAID") {
    return { ok: true, status: payment.status, amountPaid: payment.amountPaid, message: "Payment is not completed" };
  }
  const transaction = payment.transactions?.at(-1);
  const verifiedData: WebhookData = {
    orderCode: payment.orderCode,
    amount: payment.amountPaid,
    description: transaction?.description ?? order.payment_content,
    accountNumber: transaction?.accountNumber ?? "PAYOS_RECONCILIATION",
    reference: transaction?.reference ?? `reconcile:${payment.id}`,
    transactionDateTime: transaction?.transactionDateTime ?? new Date().toISOString(),
    currency: "VND",
    paymentLinkId: payment.id,
    code: "00",
    desc: "Authenticated payment-link reconciliation",
  };
  return processVerifiedPayOSWebhook(verifiedData, {
    source: "PAYOS_AUTHENTICATED_RECONCILIATION",
    paymentLinkId: payment.id,
    orderCode: payment.orderCode,
    status: payment.status,
    amountPaid: payment.amountPaid,
  });
}

export async function reconcilePendingTelegramPayOSPayments(limit = 5) {
  const boundedLimit = Math.max(1, Math.min(limit, 10));
  const orders = await database()<Array<{ order_code: string }>>`
    select target_order.order_code
    from private.orders target_order
    where target_order.status = 'CHO_THANH_TOAN'
      and target_order.payment_status = 'PENDING'
      and target_order.payos_order_code is not null
      and exists (
        select 1
        from private.telegram_order_links telegram_link
        where telegram_link.order_id = target_order.id
      )
      and (
        target_order.created_at >= now() - interval '2 hours'
        or target_order.payment_expires_at <= now()
      )
    order by target_order.payment_expires_at asc nulls last, target_order.order_code desc
    limit ${boundedLimit}
  `;
  const results: Array<{
    orderCode: string;
    ok: boolean;
    status: string;
  }> = [];

  for (const order of orders) {
    try {
      const result = await reconcilePayOSPaymentForOrder(order.order_code);
      results.push({
        orderCode: order.order_code,
        ok: result.ok,
        status: result.status,
      });
    } catch {
      results.push({
        orderCode: order.order_code,
        ok: false,
        status: "CHECK_FAILED",
      });
    }
  }

  return {
    checked: results.length,
    matched: results.filter((result) => result.status === "MATCHED").length,
    results,
  };
}

export async function processVerifiedPayOSWebhook(verifiedData: WebhookData, rawPayload: unknown) {
  return withTransaction(async (tx) => {
    const [duplicate] = await tx<{ id: string }[]>`
      select id from private.payment_events
      where provider_code = 'PAYOS' and (transaction_id = ${verifiedData.reference} or payos_order_code = ${verifiedData.orderCode})
        and status = 'MATCHED' limit 1
    `;
    if (duplicate) {
      await writeAuditLog({
        eventType: "PAYMENT_DUPLICATE", actorType: "SYSTEM", outcome: "DUPLICATE",
        metadata: { transactionId: verifiedData.reference, payosOrderCode: verifiedData.orderCode }, sql: tx,
      });
      return { ok: true, status: "DUPLICATE", message: "Duplicate payOS webhook skipped" };
    }

    const [order] = await tx<(Order & ProviderFulfillmentState)[]>`
      select o.*, p.code as provider_code,
        (p.is_active and p.archived_at is null
          and pp.is_active and pp.archived_at is null) as provider_is_active,
        p.health_status as provider_health_status, p.balance_status as provider_balance_status,
        p.circuit_open_until as provider_circuit_open_until,
        coalesce(pp.raw_data->>'api_enabled', 'true') as provider_api_enabled
      from private.orders o
      left join private.providers p on p.id = o.provider_id
      left join private.provider_products pp on pp.id = o.provider_product_id
      where o.payos_order_code = ${verifiedData.orderCode}
      for update of o
    `;
    if (!order) {
      await tx`
        insert into private.payment_events (provider_code, transaction_id, payos_order_code, amount, description, raw_payload, status, error_message)
        values ('PAYOS', ${verifiedData.reference}, ${verifiedData.orderCode}, ${verifiedData.amount}, ${verifiedData.description}, ${tx.json(rawPayload as never)}, 'UNMATCHED', 'No matching order')
        on conflict do nothing
      `;
      await writeAuditLog({
        eventType: "PAYMENT_UNMATCHED", actorType: "SYSTEM", outcome: "MISMATCH",
        metadata: { payosOrderCode: verifiedData.orderCode }, sql: tx,
      });
      return { ok: true, status: "UNMATCHED", message: "No matching order" };
    }

    if (verifiedData.code !== "00" || Math.round(toNumber(verifiedData.amount)) !== Math.round(toNumber(order.sell_price))) {
      const status = verifiedData.code === "00" ? "AMOUNT_MISMATCH" : "PAYMENT_REJECTED";
      await tx`
        insert into private.payment_events (provider_code, transaction_id, order_code, payos_order_code, amount, description, raw_payload, matched_order_id, status, error_message)
        values ('PAYOS', ${verifiedData.reference}, ${order.order_code}, ${verifiedData.orderCode}, ${verifiedData.amount}, ${verifiedData.description}, ${tx.json(rawPayload as never)}, ${order.id}, ${status}, 'Payment did not satisfy order')
        on conflict do nothing
      `;
      await writeAuditLog({
        eventType: `PAYMENT_${status}`, actorType: "SYSTEM", orderId: order.id,
        outcome: "MISMATCH", visitorId: order.visitor_id, visitorSessionId: order.visitor_session_id,
        entityType: "ORDER", entityId: order.id,
        metadata: { payosOrderCode: verifiedData.orderCode }, sql: tx,
      });
      return { ok: true, status, orderCode: order.order_code, message: "Payment did not satisfy order" };
    }

    if (order.status !== "CHO_THANH_TOAN") {
      await writeAuditLog({
        eventType: "PAYMENT_DUPLICATE", actorType: "SYSTEM", orderId: order.id,
        outcome: "DUPLICATE", visitorId: order.visitor_id, visitorSessionId: order.visitor_session_id,
        entityType: "ORDER", entityId: order.id,
        metadata: { reason: "ORDER_ALREADY_PROCESSED", orderStatus: order.status }, sql: tx,
      });
      return { ok: true, status: "DUPLICATE", orderCode: order.order_code, message: "Order already processed" };
    }

    const [paymentEvent] = await tx<{ id: string }[]>`
      insert into private.payment_events (provider_code, transaction_id, order_code, payos_order_code, amount, description, raw_payload, matched_order_id, status)
      values ('PAYOS', ${verifiedData.reference}, ${order.order_code}, ${verifiedData.orderCode}, ${verifiedData.amount}, ${verifiedData.description}, ${tx.json(rawPayload as never)}, ${order.id}, 'MATCHED')
      on conflict do nothing returning id
    `;
    if (!paymentEvent) {
      await writeAuditLog({
        eventType: "PAYMENT_DUPLICATE", actorType: "SYSTEM", orderId: order.id,
        outcome: "DUPLICATE", visitorId: order.visitor_id, visitorSessionId: order.visitor_session_id,
        entityType: "ORDER", entityId: order.id,
        metadata: { reason: "PAYMENT_EVENT_CONFLICT" }, sql: tx,
      });
      return { ok: true, status: "DUPLICATE", orderCode: order.order_code, message: "Duplicate transaction skipped" };
    }

    const isLocalInventory = order.fulfillment_type === "LOCAL_INVENTORY";
    const isManualFulfillment = !isLocalInventory
      && (order.fulfillment_type === "MANUAL" || order.provider_code === "OWN_STORE");
    // A cached LOW flag must not block a newly topped-up wallet. The provider
    // purchase is idempotent and returns the current balance authoritatively.
    const fulfillmentBlock = isManualFulfillment || isLocalInventory
      ? null
      : getProviderFulfillmentBlock(order, { ignoreWalletLow: true });
    const requiresAdmin = isManualFulfillment || Boolean(fulfillmentBlock);
    const paidStatus = requiresAdmin ? "CHO_XU_LY_THU_CONG" : "DA_THANH_TOAN";
    await tx`
      update private.orders set status = ${paidStatus}, payment_provider = 'PAYOS', payment_status = 'PAID',
        paid_amount = ${verifiedData.amount}, paid_at = now(), payos_payment_link_id = ${verifiedData.paymentLinkId || order.payos_payment_link_id},
        note = ${fulfillmentBlock?.message ?? order.note}, updated_at = now()
      where id = ${order.id}
    `;
    if (order.voucher_id) {
      const voucherTransition = await redeemVoucherForOrderInTransaction(tx, order.id);
      if (!voucherTransition?.ok) {
        throw new Error(`VOUCHER_REDEEM_FAILED:${voucherTransition?.errorCode ?? "RESERVATION_NOT_FOUND"}`);
      }
    }
    await tx`
      insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
      values (${order.id}, ${order.order_code}, 'PAYMENT_CONFIRMED', 'CHO_THANH_TOAN', ${paidStatus}, 'PAYOS', ${tx.json({ transactionId: verifiedData.reference, amount: verifiedData.amount, fulfillmentType: order.fulfillment_type, deferredReason: fulfillmentBlock?.code ?? null })})
    `;
    if (order.visitor_id && order.visitor_session_id) {
      await writeActivityEvent({
        context: {
          visitorId: order.visitor_id,
          sessionId: order.visitor_session_id,
          customerId: order.customer_id,
        },
        eventType: "PAYMENT_SUCCESS",
        path: `/order/${order.order_code}/payment`,
        shopProductId: order.shop_product_id,
        orderId: order.id,
        metadata: { provider: "PAYOS" },
      }, tx);
    }
    await writeAuditLog({
      eventType: "PAYMENT_MATCHED", actorType: "SYSTEM", orderId: order.id,
      outcome: "SUCCESS", visitorId: order.visitor_id, visitorSessionId: order.visitor_session_id,
      entityType: "ORDER", entityId: order.id,
      metadata: { transactionId: verifiedData.reference, amount: verifiedData.amount }, sql: tx,
    });
    if (requiresAdmin) {
      await tx`insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata) values ('MANUAL_FULFILLMENT_QUEUED', 'SYSTEM', ${order.id}, 'SUCCESS', ${tx.json({ transactionId: verifiedData.reference, reason: fulfillmentBlock?.code ?? "MANUAL_ORDER" })})`;
      return { ok: true, status: "MATCHED", orderCode: order.order_code, message: "Payment confirmed; order queued for admin delivery" };
    }
    const providerCode = isLocalInventory ? "LOCAL_INVENTORY" : order.provider_code ?? "";
    const [job] = await tx<FulfillmentJob[]>`
      insert into private.fulfillment_jobs (order_id, order_code, provider_code, idempotency_key, status, attempts, max_attempts, metadata)
      values (${order.id}, ${order.order_code}, ${providerCode}, ${`fulfillment:${order.id}`}, 'PENDING', 0, 3, '{}'::jsonb)
      on conflict do nothing returning *
    `;
    if (!job) throw new Error("Paid order could not create fulfillment outbox job");
    await writeAuditLog({
      eventType: "FULFILLMENT_QUEUED", actorType: "SYSTEM", orderId: order.id,
      outcome: "SUCCESS", entityType: "FULFILLMENT_JOB", entityId: job.id,
      metadata: { providerCode, attempts: 0 }, sql: tx,
    });
    return { ok: true, status: "MATCHED", orderCode: order.order_code, fulfillmentJob: job, message: "Payment and outbox committed" };
  });
}
