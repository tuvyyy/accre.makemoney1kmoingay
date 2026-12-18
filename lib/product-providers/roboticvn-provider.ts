import { env } from "@/lib/env";
import type { FulfillmentInput, FulfillmentResult, ProductProviderAdapter } from "./types";
import { createRoboticvnClient, RoboticvnApiError } from "./roboticvn-client";

const identifier = /^[a-zA-Z0-9_-]{1,120}$/;
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const clean = (value: unknown) => typeof value === "string" ? value.replace(/[\r\n]+/g, " / ").trim() : "";

// Every RoboticVN endpoint wraps its body in "data"; accept the bare form too.
// The two account names are aliases for the same goods; never concatenate them.
export function deliveryList(payload: Record<string, unknown>) {
  if (Array.isArray(payload.data)) return payload.data;
  const body = Object.keys(record(payload.data)).length ? record(payload.data) : payload;
  return body.delivered_accounts ?? body.deliveredAccount ?? body.deliveredAccounts ?? body.accounts;
}

export function deliveryLine(value: unknown) {
  if (typeof value === "string") return clean(value);
  const delivery = record(value);
  const parts = [clean(delivery.account), clean(delivery.password), clean(delivery.additional_info)].filter(Boolean);
  if (parts.length) return parts.join(" | ");
  return clean(delivery.content) || clean(delivery.value) || clean(delivery.credential) || clean(delivery.data);
}

// Field names only, never values, so a format change is visible in the admin error.
function responseKeys(payload: Record<string, unknown>) {
  const body = record(payload.data);
  return [...Object.keys(payload), ...Object.keys(body).map(key => "data." + key)].join(",").slice(0, 160) || "none";
}

// The order lookup must describe exactly the variant and quantity we bought.
// Accept harmless format differences: upper-case currency and a line item that
// omits the product ID (the variant ID is unique). The line quantity is not
// compared: the live API reported one that differed from the purchased count
// while the order and variant matched. The delivery count check caps accounts.
export function orderMismatch(order: Record<string, unknown>, items: Record<string, unknown>[], orderId: string, productId: string, variantId: string) {
  const fields: string[] = [];
  const item = items[0] ?? {};
  if (String(order.id ?? order.order_id ?? "") !== orderId) fields.push("id");
  if (items.length !== 1) fields.push("items");
  if (String(item.variant_id ?? "") !== variantId) fields.push("variant_id");
  if (item.product_id != null && String(item.product_id) !== productId) fields.push("product_id");
  if (order.currency_code != null && String(order.currency_code).toLowerCase() !== "vnd") fields.push("currency_code");
  return fields;
}

export function createRoboticvnProvider(apiKey: string, baseUrl?: string): ProductProviderAdapter {
  const request = createRoboticvnClient(apiKey, baseUrl);
  function waiting(checkpoint: Record<string, unknown>, retryAfterSeconds = 10): FulfillmentResult {
    return { success: true, providerOrderId: String(checkpoint.orderId), rawResponse: { payment: { amount: checkpoint.total } }, pending: {
      checkpoint,
      progressData: { type: "ROBOTICVN_PENDING", content: "RoboticVN đã nhận đơn, đang chờ giao tài khoản." },
      retryAfterSeconds,
    } };
  }
  return { code: "ROBOTICVN", async fulfillOrder(input: FulfillmentInput): Promise<FulfillmentResult> {
    if (!apiKey) return { success: false, errorCode: "MISSING_PROVIDER_KEY", errorMessage: "Thiếu ROBOTICVN_API_KEY" };
    const ids = (input.externalProductId ?? "").split(":");
    const quantity = input.quantity ?? 1;
    if (ids.length !== 2 || !ids.every(id => identifier.test(id)) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      return { success: false, errorCode: "INVALID_PROVIDER_PRODUCT", errorMessage: "Thiếu mã sản phẩm/biến thể RoboticVN hợp lệ." };
    }
    const [productId, variantId] = ids;
    if (input.checkpoint) {
      const checkpoint = input.checkpoint;
      if (checkpoint.provider !== "ROBOTICVN" || checkpoint.variantId !== variantId || checkpoint.productId !== productId || checkpoint.quantity !== quantity || typeof checkpoint.orderId !== "string" || !identifier.test(checkpoint.orderId) || typeof checkpoint.startedAt !== "number" || !Number.isFinite(checkpoint.startedAt) || typeof checkpoint.total !== "number" || !Number.isFinite(checkpoint.total) || checkpoint.total < 0) {
        throw new Error("ROBOTICVN_CHECKPOINT_MISMATCH; cần đối soát đơn nguồn.");
      }
      if (Date.now() - checkpoint.startedAt > 15 * 60_000) {
        return { success: false, providerOrderId: String(checkpoint.orderId), errorCode: "ROBOTICVN_DELIVERY_DELAY", errorMessage: "RoboticVN đã nhận đơn nhưng chưa giao đủ sau 15 phút. Cần kiểm tra đơn nguồn, không mua lại." };
      }
      try {
        const order = record((await request(`/api/v2/orders/${checkpoint.orderId}`)).data);
        const items = Array.isArray(order.items) ? order.items.map(record) : [];
        const mismatch = orderMismatch(order, items, checkpoint.orderId, productId, variantId);
        // Name the differing fields (never values) so admins can tell a format change from a wrong order.
        if (mismatch.length) throw new Error(`ROBOTICVN_ORDER_MISMATCH: ${mismatch.join(", ")}`);
        if (["canceled", "cancelled"].includes(String(order.status))) throw new Error("ROBOTICVN_ORDER_CANCELLED");
        const payload = await request(`/api/v2/orders/${checkpoint.orderId}/delivery`);
        const deliveries = deliveryList(payload);
        if (!Array.isArray(deliveries)) throw new Error(`ROBOTICVN_INVALID_DELIVERY: keys=${responseKeys(payload)}`);
        const lines = deliveries.map(value => {
          const delivery = record(value);
          if (delivery.item_id && items[0].id && delivery.item_id !== items[0].id) throw new Error("ROBOTICVN_DELIVERY_ITEM_MISMATCH");
          if (delivery.quantity != null && Number(delivery.quantity) > 1) throw new Error("ROBOTICVN_DELIVERY_QUANTITY_AMBIGUOUS");
          return deliveryLine(value);
        }).filter(Boolean);
        if (lines.length > quantity) throw new Error("ROBOTICVN_DELIVERY_QUANTITY_MISMATCH");
        if (lines.length < quantity) return waiting(checkpoint);
        return { success: true, providerOrderId: String(checkpoint.orderId),
          deliveryData: { type: "ROBOTICVN_ACCOUNT", content: lines.join("\n"), raw: payload },
          rawResponse: { payment: { amount: checkpoint.total }, providerOrderId: checkpoint.orderId } };
      } catch (error) {
        if (error instanceof RoboticvnApiError && (error.status === 429 || error.status >= 500)) return waiting(checkpoint, error.retryAfterSeconds ?? 15);
        // GET transport/parse failures are safe to poll again; identity mismatches need admin review.
        if (error instanceof Error && /^ROBOTICVN_/.test(error.message)) throw error;
        return waiting(checkpoint, 15);
      }
    }
    // A quote cannot spend money. Failures here are safe to retry.
    let quote: Record<string, unknown>;
    try { quote = record((await request(`/api/v2/products/${productId}/quote`, { variant_id: variantId, quantity, currency_code: "vnd" })).data); }
    catch (error) { return { success: false, errorCode: "ROBOTICVN_QUOTE_FAILED", errorMessage: "Không lấy được báo giá RoboticVN; chưa mua hàng.", retryAfterSeconds: error instanceof RoboticvnApiError ? error.retryAfterSeconds : 15 }; }
    if (quote.product_id !== productId || quote.variant_id !== variantId || quote.quantity !== quantity || quote.currency_code !== "vnd" || quote.can_purchase !== true || typeof quote.unit_price !== "number" || typeof quote.total !== "number" || !Number.isFinite(quote.total) || quote.unit_price < 0 || quote.total < 0 || quote.total !== quote.unit_price * quantity || !Number.isFinite(input.costPrice) || quote.unit_price > input.costPrice) {
      return { success: false, errorCode: "ROBOTICVN_QUOTE_CHANGED", errorMessage: "RoboticVN hết hàng hoặc báo giá đã thay đổi. Chưa mua hàng; cần kiểm tra giá nguồn." };
    }
    // API has no documented idempotency contract. A timeout, 5xx, or malformed
    // success after this POST must go to UNKNOWN reconciliation, never auto-buy again.
    let payload: Record<string, unknown>;
    try { payload = await request("/api/v2/orders", { items: [{ variant_id: variantId, quantity }], currency_code: "vnd", payment_method: "wallet" }); }
    catch (error) {
      if (error instanceof RoboticvnApiError && [400, 401, 403, 404, 422, 429].includes(error.status)) {
        return { success: false, errorCode: `ROBOTICVN_HTTP_${error.status}`, errorMessage: `RoboticVN từ chối mua hàng (HTTP ${error.status}).`, retryAfterSeconds: error.retryAfterSeconds };
      }
      throw new Error("RoboticVN chưa xác định kết quả mua; cần đối soát trước khi thử lại.");
    }
    const checkout = record(payload.data);
    if (typeof checkout.order_id !== "string" || !identifier.test(checkout.order_id)) throw new Error("RoboticVN đã nhận yêu cầu nhưng thiếu mã đơn; cần đối soát trước khi thử lại.");
    // Persist the checkpoint before any delivery polling can fail.
    const payment = record(checkout.payment);
    const actualTotal = typeof payment.amount === "number" && Number.isFinite(payment.amount) && payment.amount >= 0 ? payment.amount : quote.total;
    return waiting({ provider: "ROBOTICVN", orderId: checkout.order_id, productId, variantId, quantity, total: actualTotal, startedAt: Date.now() });
  } };
}

export const roboticvnProvider = createRoboticvnProvider(env.roboticvnApiKey, env.roboticvnApiBaseUrl);
