import "server-only";
import { createHash } from "node:crypto";
import type { CreatePaymentLinkResponse, Webhook, WebhookData } from "@payos/node";
import { database, withTransaction } from "@/lib/database";
import { env } from "@/lib/env";
import { ORDER_PAYMENT_HOLD_TTL_SECONDS } from "@/lib/order-expiration-policy";
import { getPayOSClient } from "@/lib/payments/payos-client";
import { getProviderFulfillmentBlock, type ProviderFulfillmentState } from "@/lib/services/provider-fulfillment-readiness";
import type { FulfillmentJob, Order } from "@/types";
import { writeAuditLog } from "@/lib/security/audit";
import { writeActivityEvent } from "@/lib/tracking/events";
import {
  redeemVoucherForOrderInTransaction,
  releaseVoucherForOrderInTransaction,
} from "@/lib/services/voucher-service";
import { expireUnpaidOrder } from "@/lib/services/order-expiration-service";
import { releaseLocalInventoryForOrder } from "@/lib/services/order-inventory-reservation";
import { paymentDescriptionForOrder } from "@/lib/payments/payment-description";

export const PAYOS_PAYMENT_TTL_SECONDS = ORDER_PAYMENT_HOLD_TTL_SECONDS;
export const MIN_PAYOS_ORDER_AMOUNT = 2_000;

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
function shortDescription(order: Order) { return paymentDescriptionForOrder(order.id); }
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
  if (paymentDeadlinePassed(order)) {
    await expireUnpaidOrder(order.order_code, { reason: "Checkout expired before PayOS link creation" });
    throw new Error("Payment window expired");
  }

  const amount = Math.round(toNumber(order.sell_price));
  if (!Number.isSafeInteger(amount) || amount < MIN_PAYOS_ORDER_AMOUNT) {
    throw new Error("PAYOS_AMOUNT_TOO_LOW");
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payosOrderCode = generatePayOSOrderCode();
    const baseUrl = appUrl();
    const paymentLink: CreatePaymentLinkResponse = await getPayOSClient().paymentRequests.create({
      orderCode: payosOrderCode,
      amount,
      description: shortDescription(order),
      items: amount % (order.quantity ?? 1) === 0
        ? [{ name: order.product_name.slice(0, 120), price: amount / (order.quantity ?? 1), quantity: order.quantity ?? 1 }]
        : [{ name: `${order.product_name} × ${order.quantity ?? 1}`.slice(0, 120), price: amount, quantity: 1 }],
      returnUrl: `${baseUrl}/order/${encodeURIComponent(order.order_code)}`,
      cancelUrl: `${baseUrl}/order/${encodeURIComponent(order.order_code)}/payment?cancelled=1`,
      expiredAt: Math.floor((order.payment_expires_at
        ? new Date(order.payment_expires_at).getTime()
        : Date.now() + PAYOS_PAYMENT_TTL_SECONDS * 1000) / 1000),
    }, { timeout: 12_000, maxRetries: 0 });
    try {
      const [updated] = await database()<Order[]>`
        update private.orders set payment_provider = 'PAYOS', payment_status = 'PENDING',
          payos_order_code = ${payosOrderCode}, payos_checkout_url = ${paymentLink.checkoutUrl},
          payos_qr_code = ${paymentLink.qrCode ?? null}, payos_payment_link_id = ${paymentLink.paymentLinkId ?? null},
          payos_bank_code = ${paymentLink.bin ?? null}, payos_account_number = ${paymentLink.accountNumber ?? null},
          payos_account_name = ${paymentLink.accountName ?? null}, payos_description = ${paymentLink.description ?? shortDescription(order)},
          payment_content = ${paymentLink.description ?? shortDescription(order)},
          payment_expires_at = coalesce(payment_expires_at, now() + (${PAYOS_PAYMENT_TTL_SECONDS} * interval '1 second')),
          updated_at = now()
        where id = ${order.id} and status = 'CHO_THANH_TOAN' and payos_order_code is null
        returning *
      `;
      if (!updated) {
        const [current] = await database()<Order[]>`select * from private.orders where id = ${order.id}`;
        const concurrent = current && paymentInfoFromOrder(current);
        if (concurrent) return concurrent;
        try {
          await getPayOSClient().paymentRequests.cancel(
            payosOrderCode,
            "Đơn đã hết hạn trước khi liên kết thanh toán được lưu",
          );
        } catch {
          // The link was never exposed to the customer. Keep the original
          // order state authoritative even if best-effort cleanup is delayed.
        }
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
  return expireUnpaidOrder(orderCode, { reason: "PayOS QR expired after 3 minutes without payment" });
}

export async function reconcilePayOSPaymentForOrder(orderCode: string) {
  const [order] = await database()<Order[]>`
    select * from private.orders where order_code = ${orderCode} limit 1
  `;
  if (!order) throw new Error("Order not found");
  if (order.payment_review_required) {
    return { ok: true, status: "PAYMENT_REVIEW", message: "An abnormal payment is awaiting admin review and a recorded refund" };
  }
  const canReconcileCancelledOrder = order.status === "DA_HUY" && order.payment_status === "CANCELLED";
  if (order.status !== "CHO_THANH_TOAN" && !canReconcileCancelledOrder) {
    return { ok: true, status: order.status, message: "Order is no longer awaiting payment" };
  }
  if (!order.payos_order_code) return { ok: true, status: "PENDING", message: "Payment link is not ready" };

  const requestOptions = { timeout: 5_000, maxRetries: 0 };
  let payment = await getPayOSClient().paymentRequests.get(order.payos_order_code, requestOptions);
  if (payment.status !== "PAID" && paymentDeadlinePassed(order)) {
    const terminalUnpaidStatuses = new Set(["CANCELLED", "EXPIRED", "FAILED"]);
    if (payment.status === "PENDING") {
      try {
        payment = await getPayOSClient().paymentRequests.cancel(
          order.payos_order_code,
          "Hết thời hạn thanh toán 3 phút",
          requestOptions,
        );
      } catch {
        // A payment can arrive between the authoritative GET and cancellation.
        // Read PayOS once more and never cancel locally unless PayOS confirms a
        // terminal unpaid state.
        payment = await getPayOSClient().paymentRequests.get(order.payos_order_code, requestOptions);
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

export async function reconcilePendingTelegramPayOSPayments(
  limit = 5,
  reconcile = reconcilePayOSPaymentForOrder,
) {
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
      const result = await reconcile(order.order_code);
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

function webhookTransactionId(verifiedData: WebhookData) {
  return verifiedData.reference?.trim()
    || `payos:${verifiedData.paymentLinkId || verifiedData.orderCode}:${verifiedData.orderCode}`;
}

function webhookPayloadHash(rawPayload: unknown) {
  let serialized = "";
  try {
    serialized = JSON.stringify(rawPayload);
  } catch {
    serialized = "UNSERIALIZABLE_VERIFIED_PAYLOAD";
  }
  return createHash("sha256").update(serialized).digest("hex");
}

export async function processVerifiedPayOSWebhook(verifiedData: WebhookData, rawPayload: unknown) {
  // payOS sends this documented fixture when registering a webhook:
  // https://payos.vn/docs/api/ (Confirm webhook). Verify its signature first,
  // then acknowledge it without recording fictitious money or a refund review.
  if (verifiedData.orderCode === 123 && verifiedData.amount === 3000
    && verifiedData.description === "VQRIO123"
    && verifiedData.accountNumber === "12345678"
    && verifiedData.reference === "TF230204212323"
    && verifiedData.paymentLinkId === "124c33293c43417ab7879e14c8d9eb18"
    && verifiedData.code === "00") {
    return { ok: true, status: "WEBHOOK_TEST", message: "payOS webhook validation acknowledged" };
  }
  const transactionId = webhookTransactionId(verifiedData);
  const sql = database();
  const [receipt] = await sql<{ id: string }[]>`
    insert into private.payment_webhook_receipts (
      provider_code, transaction_id, provider_order_code, payload_hash, raw_payload
    ) values (
      'PAYOS', ${transactionId}, ${verifiedData.orderCode},
      ${webhookPayloadHash(rawPayload)}, ${sql.json(rawPayload as never)}
    ) returning id
  `;
  if (!receipt) throw new Error("PAYMENT_WEBHOOK_RECEIPT_CREATE_FAILED");

  try {
    return await withTransaction(async (tx) => {
      const finishReceipt = async (outcome: string, paymentEventId?: string | null, orderId?: string | null) => {
        await tx`
          update private.payment_webhook_receipts set outcome = ${outcome},
            payment_event_id = ${paymentEventId ?? null}, matched_order_id = ${orderId ?? null},
            processed_at = now()
          where id = ${receipt.id}
        `;
      };

    const [sameTransaction] = await tx<Array<{
      amount: number | string;
      id: string;
      matched_order_id: string | null;
      payos_order_code: number | string | null;
      status: string;
    }>>`
      select id, amount, matched_order_id, payos_order_code, status
      from private.payment_events
      where provider_code = 'PAYOS' and transaction_id = ${transactionId}
      limit 1
    `;
    const rejectedEventToPromote = verifiedData.code === "00"
      && sameTransaction?.status === "PAYMENT_REJECTED"
      && Number(sameTransaction.payos_order_code) === Number(verifiedData.orderCode)
      ? sameTransaction
      : null;
    if (sameTransaction && !rejectedEventToPromote) {
      const sameOutcomeClass = (sameTransaction.status === "PAYMENT_REJECTED") === (verifiedData.code !== "00");
      const exactDuplicate = sameOutcomeClass
        && Number(sameTransaction.payos_order_code) === Number(verifiedData.orderCode)
        && Math.round(toNumber(sameTransaction.amount)) === Math.round(toNumber(verifiedData.amount));
      await finishReceipt(exactDuplicate ? "DUPLICATE" : "DUPLICATE_CONFLICT", sameTransaction.id, sameTransaction.matched_order_id);
      await writeAuditLog({
        eventType: exactDuplicate ? "PAYMENT_DUPLICATE" : "PAYMENT_DUPLICATE_CONFLICT",
        actorType: "SYSTEM", outcome: exactDuplicate ? "DUPLICATE" : "MISMATCH",
        orderId: sameTransaction.matched_order_id,
        metadata: { transactionId, payosOrderCode: verifiedData.orderCode }, sql: tx,
      });
      return { ok: true, status: "DUPLICATE", message: "Duplicate payOS transaction skipped" };
    }

    const recordConfirmedMoneyEvent = async (input: {
      errorMessage?: string | null;
      matchedOrderId?: string | null;
      orderCode?: string | null;
      reviewReason?: "UNMATCHED_ORDER" | "AMOUNT_MISMATCH" | "LATE_AFTER_CANCELLATION" | "MULTIPLE_PAYMENT" | null;
      status: "UNMATCHED" | "MULTIPLE_PAYMENT" | "AMOUNT_MISMATCH" | "LATE_PAYMENT" | "MATCHED";
    }) => {
      const reviewStatus = input.reviewReason ? "PENDING" : "NOT_REQUIRED";
      if (rejectedEventToPromote) {
        const [promoted] = await tx<{ id: string }[]>`
          update private.payment_events set
            order_code = ${input.orderCode ?? null}, payos_order_code = ${verifiedData.orderCode},
            amount = ${verifiedData.amount}, description = ${verifiedData.description},
            raw_payload = ${tx.json(rawPayload as never)}, matched_order_id = ${input.matchedOrderId ?? null},
            status = ${input.status}, error_message = ${input.errorMessage ?? null},
            review_status = ${reviewStatus}, review_reason = ${input.reviewReason ?? null},
            review_resolution = null, review_note = null, refund_reference = null,
            reviewed_at = null, reviewed_by = null
          where id = ${rejectedEventToPromote.id} and status = 'PAYMENT_REJECTED'
          returning id
        `;
        return promoted;
      }
      const [created] = await tx<{ id: string }[]>`
        insert into private.payment_events (
          provider_code, transaction_id, order_code, payos_order_code, amount, description,
          raw_payload, matched_order_id, status, error_message, review_status, review_reason
        ) values (
          'PAYOS', ${transactionId}, ${input.orderCode ?? null}, ${verifiedData.orderCode},
          ${verifiedData.amount}, ${verifiedData.description}, ${tx.json(rawPayload as never)},
          ${input.matchedOrderId ?? null}, ${input.status}, ${input.errorMessage ?? null},
          ${reviewStatus}, ${input.reviewReason ?? null}
        ) on conflict do nothing returning id
      `;
      return created;
    };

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
      const successfulMoney = verifiedData.code === "00";
      const paymentEvent = successfulMoney
        ? await recordConfirmedMoneyEvent({
          errorMessage: "No matching order",
          reviewReason: "UNMATCHED_ORDER",
          status: "UNMATCHED",
        })
        : (await tx<{ id: string }[]>`
          insert into private.payment_events (
            provider_code, transaction_id, payos_order_code, amount, description, raw_payload,
            status, error_message
          ) values (
            'PAYOS', ${transactionId}, ${verifiedData.orderCode}, ${verifiedData.amount},
            ${verifiedData.description}, ${tx.json(rawPayload as never)},
            'PAYMENT_REJECTED', 'No matching order'
          ) on conflict do nothing returning id
        `)[0];
      if (!paymentEvent) {
        await finishReceipt("DUPLICATE");
        return { ok: true, status: "DUPLICATE", message: "Duplicate transaction skipped" };
      }
      await finishReceipt(successfulMoney ? "UNMATCHED_REVIEW" : "PAYMENT_REJECTED", paymentEvent.id);
      await writeAuditLog({
        eventType: successfulMoney ? "PAYMENT_UNMATCHED" : "PAYMENT_PAYMENT_REJECTED",
        actorType: "SYSTEM", outcome: successfulMoney ? "MISMATCH" : "FAILURE",
        entityType: "PAYMENT", entityId: paymentEvent.id,
        metadata: { payosOrderCode: verifiedData.orderCode, transactionId }, sql: tx,
      });
      return {
        ok: true,
        status: successfulMoney ? "PAYMENT_REVIEW" : "PAYMENT_REJECTED",
        message: successfulMoney ? "Money received without a matching order; refund review required" : "Payment was rejected",
      };
    }

    if (verifiedData.code !== "00") {
      const [paymentEvent] = await tx<{ id: string }[]>`
        insert into private.payment_events (
          provider_code, transaction_id, order_code, payos_order_code, amount, description,
          raw_payload, matched_order_id, status, error_message
        ) values (
          'PAYOS', ${transactionId}, ${order.order_code}, ${verifiedData.orderCode},
          ${verifiedData.amount}, ${verifiedData.description}, ${tx.json(rawPayload as never)},
          ${order.id}, 'PAYMENT_REJECTED', 'PayOS did not confirm money received'
        ) on conflict do nothing returning id
      `;
      await finishReceipt("PAYMENT_REJECTED", paymentEvent?.id, order.id);
      return { ok: true, status: "PAYMENT_REJECTED", orderCode: order.order_code, message: "Payment was rejected" };
    }

    const [existingMoney] = await tx<{ id: string }[]>`
      select id from private.payment_events
      where provider_code = 'PAYOS' and payos_order_code = ${verifiedData.orderCode}
        and status in ('MATCHED', 'LATE_PAYMENT', 'AMOUNT_MISMATCH', 'MULTIPLE_PAYMENT')
      order by created_at limit 1
    `;
    if (existingMoney) {
      const paymentEvent = await recordConfirmedMoneyEvent({
        errorMessage: "A second distinct transaction paid the same PayOS order",
        matchedOrderId: order.id,
        orderCode: order.order_code,
        reviewReason: "MULTIPLE_PAYMENT",
        status: "MULTIPLE_PAYMENT",
      });
      if (!paymentEvent) {
        await finishReceipt("DUPLICATE", existingMoney.id, order.id);
        return { ok: true, status: "DUPLICATE", orderCode: order.order_code, message: "Duplicate transaction skipped" };
      }
      await tx`
        update private.orders set payment_review_required = true,
          payment_review_reason = coalesce(payment_review_reason, 'MULTIPLE_PAYMENT'), updated_at = now()
        where id = ${order.id}
      `;
      await finishReceipt("MULTIPLE_PAYMENT_REVIEW", paymentEvent.id, order.id);
      await writeAuditLog({
        eventType: "MULTIPLE_PAYMENT_REVIEW_REQUIRED", actorType: "SYSTEM", orderId: order.id,
        outcome: "MISMATCH", entityType: "PAYMENT", entityId: paymentEvent.id,
        metadata: { transactionId, payosOrderCode: verifiedData.orderCode, amount: verifiedData.amount }, sql: tx,
      });
      return { ok: true, status: "PAYMENT_REVIEW", orderCode: order.order_code, message: "Additional payment requires refund review" };
    }

    const amountMatches = Math.round(toNumber(verifiedData.amount)) === Math.round(toNumber(order.sell_price));
    if (!amountMatches) {
      const reviewNote = "PayOS confirmed money received, but the amount does not match the order. Do not fulfill; refund review is required.";
      const paymentEvent = await recordConfirmedMoneyEvent({
        errorMessage: "Paid amount does not match the order",
        matchedOrderId: order.id,
        orderCode: order.order_code,
        reviewReason: "AMOUNT_MISMATCH",
        status: "AMOUNT_MISMATCH",
      });
      if (!paymentEvent) {
        await finishReceipt("DUPLICATE", null, order.id);
        return { ok: true, status: "DUPLICATE", orderCode: order.order_code, message: "Duplicate transaction skipped" };
      }
      await tx`
        update private.orders set status = case when status = 'CHO_THANH_TOAN' then 'DA_HUY' else status end,
          payment_provider = 'PAYOS', payment_status = 'PAID', payment_review_required = true,
          payment_review_reason = 'AMOUNT_MISMATCH', paid_amount = ${verifiedData.amount}, paid_at = now(),
          payos_payment_link_id = ${verifiedData.paymentLinkId || order.payos_payment_link_id},
          note = ${reviewNote}, updated_at = now()
        where id = ${order.id}
      `;
      if (order.status === "CHO_THANH_TOAN") {
        if (order.voucher_id) {
          const voucherTransition = await releaseVoucherForOrderInTransaction(tx, order.id);
          if (!voucherTransition?.ok) throw new Error(`VOUCHER_RELEASE_FAILED:${voucherTransition?.errorCode ?? "RESERVATION_NOT_FOUND"}`);
        }
        await releaseLocalInventoryForOrder(tx, {
          actorType: "SYSTEM", orderCode: order.order_code, orderId: order.id,
          reason: "PAYMENT_AMOUNT_MISMATCH",
        });
      }
      await tx`
        insert into private.order_events (order_id, order_code, action, old_status, new_status, note, actor, metadata)
        values (${order.id}, ${order.order_code}, 'PAYMENT_REVIEW_REQUIRED', ${order.status},
          ${order.status === "CHO_THANH_TOAN" ? "DA_HUY" : order.status}, ${reviewNote}, 'PAYOS',
          ${tx.json({ transactionId, reason: "AMOUNT_MISMATCH", expected: order.sell_price, received: verifiedData.amount })})
      `;
      await finishReceipt("AMOUNT_MISMATCH_REVIEW", paymentEvent.id, order.id);
      await writeAuditLog({
        eventType: "PAYMENT_AMOUNT_MISMATCH", actorType: "SYSTEM", orderId: order.id,
        outcome: "MISMATCH", entityType: "PAYMENT", entityId: paymentEvent.id,
        metadata: { transactionId, expected: order.sell_price, received: verifiedData.amount }, sql: tx,
      });
      return { ok: true, status: "PAYMENT_REVIEW", orderCode: order.order_code, message: "Amount mismatch requires refund review" };
    }

    if (order.status !== "CHO_THANH_TOAN") {
      const reviewReason = ["DA_HUY", "DA_HOAN_TIEN"].includes(order.status)
        || order.payment_status === "CANCELLED" || order.payment_status === "REFUNDED"
        ? "LATE_AFTER_CANCELLATION"
        : "MULTIPLE_PAYMENT";
      const eventStatus = reviewReason === "LATE_AFTER_CANCELLATION" ? "LATE_PAYMENT" : "MULTIPLE_PAYMENT";
      const reviewNote = reviewReason === "LATE_AFTER_CANCELLATION"
        ? "Money arrived after the order was cancelled or refunded. Do not fulfill; refund review is required."
        : "Money arrived for an order that was already being processed. Review and refund the additional payment.";
      const paymentEvent = await recordConfirmedMoneyEvent({
        matchedOrderId: order.id,
        orderCode: order.order_code,
        reviewReason,
        status: eventStatus,
      });
      if (!paymentEvent) {
        await finishReceipt("DUPLICATE", null, order.id);
        return { ok: true, status: "DUPLICATE", orderCode: order.order_code, message: "Duplicate transaction skipped" };
      }
      await tx`
        update private.orders set payment_provider = 'PAYOS', payment_status = 'PAID',
          payment_review_required = true, payment_review_reason = ${reviewReason},
          paid_amount = ${verifiedData.amount}, paid_at = now(),
          payos_payment_link_id = ${verifiedData.paymentLinkId || order.payos_payment_link_id},
          note = ${reviewNote}, updated_at = now()
        where id = ${order.id}
      `;
      await tx`
        insert into private.order_events (order_id, order_code, action, old_status, new_status, note, actor, metadata)
        values (${order.id}, ${order.order_code}, 'PAYMENT_REVIEW_REQUIRED', ${order.status}, ${order.status},
          ${reviewNote}, 'PAYOS', ${tx.json({ transactionId, reason: reviewReason, amount: verifiedData.amount })})
      `;
      await finishReceipt(`${eventStatus}_REVIEW`, paymentEvent.id, order.id);
      await writeAuditLog({
        eventType: `${eventStatus}_REVIEW_REQUIRED`, actorType: "SYSTEM", orderId: order.id,
        outcome: "MISMATCH", entityType: "PAYMENT", entityId: paymentEvent.id,
        metadata: { transactionId, amount: verifiedData.amount, previousStatus: order.status }, sql: tx,
      });
      return { ok: true, status: "PAYMENT_REVIEW", orderCode: order.order_code, message: "Payment requires admin refund review" };
    }

    const paymentEvent = await recordConfirmedMoneyEvent({
      matchedOrderId: order.id,
      orderCode: order.order_code,
      status: "MATCHED",
    });
    if (!paymentEvent) {
      await finishReceipt("DUPLICATE", null, order.id);
      return { ok: true, status: "DUPLICATE", orderCode: order.order_code, message: "Duplicate transaction skipped" };
    }

    const isLocalInventory = order.fulfillment_type === "LOCAL_INVENTORY";
    const isManualFulfillment = !isLocalInventory
      && (order.fulfillment_type === "MANUAL" || order.provider_code === "OWN_STORE");
    const fulfillmentBlock = isManualFulfillment || isLocalInventory
      ? null
      : getProviderFulfillmentBlock(order, { ignoreWalletLow: true });
    const requiresAdmin = isManualFulfillment || Boolean(fulfillmentBlock);
    const paidStatus = requiresAdmin ? "CHO_XU_LY_THU_CONG" : "DA_THANH_TOAN";
    await tx`
      update private.orders set status = ${paidStatus}, payment_provider = 'PAYOS', payment_status = 'PAID',
        payment_review_required = false, payment_review_reason = null,
        paid_amount = ${verifiedData.amount}, paid_at = now(),
        payos_payment_link_id = ${verifiedData.paymentLinkId || order.payos_payment_link_id},
        note = ${fulfillmentBlock?.message ?? order.note}, updated_at = now()
      where id = ${order.id}
    `;
    if (order.voucher_id) {
      const voucherTransition = await redeemVoucherForOrderInTransaction(tx, order.id);
      if (!voucherTransition?.ok) throw new Error(`VOUCHER_REDEEM_FAILED:${voucherTransition?.errorCode ?? "RESERVATION_NOT_FOUND"}`);
    }
    await tx`
      insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
      values (${order.id}, ${order.order_code}, 'PAYMENT_CONFIRMED', 'CHO_THANH_TOAN', ${paidStatus}, 'PAYOS',
        ${tx.json({ transactionId, amount: verifiedData.amount, fulfillmentType: order.fulfillment_type, deferredReason: fulfillmentBlock?.code ?? null })})
    `;
    if (order.visitor_id && order.visitor_session_id) {
      await writeActivityEvent({
        context: { visitorId: order.visitor_id, sessionId: order.visitor_session_id, customerId: order.customer_id },
        eventType: "PAYMENT_SUCCESS", path: `/order/${order.order_code}/payment`,
        shopProductId: order.shop_product_id, orderId: order.id, metadata: { provider: "PAYOS" },
      }, tx);
    }
    await finishReceipt("MATCHED", paymentEvent.id, order.id);
    await writeAuditLog({
      eventType: "PAYMENT_MATCHED", actorType: "SYSTEM", orderId: order.id,
      outcome: "SUCCESS", visitorId: order.visitor_id, visitorSessionId: order.visitor_session_id,
      entityType: "ORDER", entityId: order.id,
      metadata: { transactionId, amount: verifiedData.amount }, sql: tx,
    });
    if (requiresAdmin) {
      await tx`insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata) values ('MANUAL_FULFILLMENT_QUEUED', 'SYSTEM', ${order.id}, 'SUCCESS', ${tx.json({ transactionId, reason: fulfillmentBlock?.code ?? "MANUAL_ORDER" })})`;
      return { ok: true, status: "MATCHED", orderCode: order.order_code, message: "Payment confirmed; order queued for admin delivery" };
    }
    const providerCode = isLocalInventory ? "LOCAL_INVENTORY" : order.provider_code ?? "";
    const [job] = await tx<FulfillmentJob[]>`
      insert into private.fulfillment_jobs (order_id, order_code, provider_code, idempotency_key, status, attempts, max_attempts, next_attempt_at, metadata)
      values (${order.id}, ${order.order_code}, ${providerCode}, ${`fulfillment:${order.id}`}, 'PENDING', 0, 3, now(), '{}'::jsonb)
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
  } catch (error) {
    try {
      await database()`
        update private.payment_webhook_receipts
        set outcome = 'PROCESSING_FAILED', processed_at = now()
        where id = ${receipt.id} and processed_at is null
      `;
    } catch {
      console.error("Could not finalize failed payOS webhook receipt", { receiptId: receipt.id });
    }
    throw error;
  }
}
