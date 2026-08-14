import "server-only";

import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import { decryptDeliveryData } from "@/lib/security/crypto";
import type { FulfillmentJob, Order, PaymentEvent } from "@/types";

type EncryptedOrderRow = Order & {
  delivery_ciphertext?: Buffer | null;
  delivery_iv?: Buffer | null;
  delivery_auth_tag?: Buffer | null;
  delivery_key_version?: number | null;
};

function toNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeOrder(row: EncryptedOrderRow, decryptDelivery = false): Order {
  const safeRow = { ...row };
  delete safeRow.delivery_ciphertext;
  delete safeRow.delivery_iv;
  delete safeRow.delivery_auth_tag;
  delete safeRow.delivery_key_version;
  let deliveryData: Record<string, unknown> | null = null;
  if (decryptDelivery && row.delivery_ciphertext && row.delivery_iv && row.delivery_auth_tag && row.delivery_key_version) {
    deliveryData = decryptDeliveryData({
      ciphertext: row.delivery_ciphertext,
      iv: row.delivery_iv,
      authTag: row.delivery_auth_tag,
      keyVersion: row.delivery_key_version,
    });
  }
  return {
    ...safeRow,
    list_price_snapshot: toNumber(row.list_price_snapshot ?? row.sell_price),
    discount_amount: toNumber(row.discount_amount),
    sell_price: toNumber(row.sell_price), cost_price: toNumber(row.cost_price), profit: toNumber(row.profit),
    paid_amount: row.paid_amount == null ? null : toNumber(row.paid_amount),
    payos_order_code: row.payos_order_code == null ? null : toNumber(row.payos_order_code),
    delivery_data: deliveryData,
    payment_raw: null,
    api_result: null,
  };
}

export async function getAdminOrders() {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<EncryptedOrderRow[]>`
    select
      id, order_code, customer_id, customer_name, customer_contact, customer_note,
      product_id, shop_product_id, provider_product_id, provider_id, external_product_id,
      product_name, list_price_snapshot, discount_amount, voucher_id,
      voucher_code_snapshot, sell_price, cost_price, profit, warranty_policy_snapshot,
      payment_content, payment_provider, payment_status, paid_amount, paid_at,
      status, fulfillment_type, note, delivered_at, warranty_started_at,
      warranty_expires_at, created_at, updated_at
    from private.orders
    order by created_at desc
    limit 500
  `)).map((row) => normalizeOrder(row, false));
}

export async function getAdminPaymentEvents() {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<PaymentEvent[]>`
    select * from private.payment_events order by created_at desc limit 200
  `)).map((row) => ({
    ...row,
    amount: toNumber(row.amount),
    payos_order_code: row.payos_order_code == null ? null : toNumber(row.payos_order_code),
  }));
}

export async function getAdminPaymentEventsForOrder(order: Order) {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<PaymentEvent[]>`
    select * from private.payment_events
    where order_code = ${order.order_code} or matched_order_id = ${order.id}
      or (${order.payos_order_code}::bigint is not null and payos_order_code = ${order.payos_order_code})
    order by created_at desc limit 50
  `)).map((row) => ({ ...row, amount: toNumber(row.amount) }));
}

export async function getAdminFulfillmentJobs() {
  if (!hasDatabaseConfig()) return [];
  return (await withDatabaseReadRetry((sql) => sql<FulfillmentJob[]>`
    select * from private.fulfillment_jobs order by created_at desc limit 200
  `)).map((row) => ({
    ...row,
    attempts: toNumber(row.attempts),
    max_attempts: toNumber(row.max_attempts),
  }));
}

export async function getAdminFulfillmentJobsForOrder(orderId: string) {
  if (!hasDatabaseConfig()) return [];
  return withDatabaseReadRetry((sql) => sql<FulfillmentJob[]>`
    select * from private.fulfillment_jobs where order_id = ${orderId} order by created_at desc limit 20
  `);
}

export async function getOrderByCode(code: string, decryptDelivery = false) {
  if (!hasDatabaseConfig()) return null;
  const [row] = await withDatabaseReadRetry((sql) => sql<EncryptedOrderRow[]>`
    select * from private.orders where order_code = ${code} limit 1
  `);
  return row ? normalizeOrder(row, decryptDelivery) : null;
}

export async function getAdminOrderByCode(code: string) {
  return getOrderByCode(code, false);
}
