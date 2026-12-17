import "server-only";
import { env } from "@/lib/env";
import { readLimitedProviderText, secureProviderFetch } from "./security";
import type { FulfillmentResult, ProductProviderAdapter } from "./types";

type Json = Record<string, unknown>;
function record(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}
function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

async function request(path: string, purchase?: { productId: number; qty: number }) {
  if (!env.nasteleApiKey) throw new Error("Thiếu khóa Nastele.");
  const response = await secureProviderFetch("NASTELE", new URL("https://nastele.online/api/partner/" + path), {
    method: purchase ? "POST" : "GET",
    headers: { "X-API-Key": env.nasteleApiKey, Accept: "application/json",
      ...(purchase && { "Content-Type": "application/json" }) },
    body: purchase ? JSON.stringify(purchase) : undefined,
    cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
  const payload = record(JSON.parse(await readLimitedProviderText(response)));
  return { status: response.status, payload, data: record(payload.data) };
}

export async function nasteleBalance() {
  const { status, payload, data } = await request("balance");
  if (status !== 200 || payload.success !== true || data.currency !== "VND"
    || (data.balance !== 0 && !positive(data.balance))) throw new Error("Số dư Nastele không hợp lệ.");
  return data.balance;
}

type Checkpoint = {
  provider: "NASTELE"; orderId: number; productId: number; quantity: number; startedAt: number;
};

function waiting(checkpoint: Checkpoint, retryAfterSeconds = 15): FulfillmentResult {
  return { success: false, providerOrderId: String(checkpoint.orderId),
    pending: { checkpoint, retryAfterSeconds,
      progressData: { type: "NASTELE_PENDING", content: "Nastele đã nhận đơn và đang xử lý." } } };
}

// The partner has no idempotency key. Any uncertain debit must stop automatic retries.
function reconcile(id?: unknown): FulfillmentResult {
  return { success: false, errorCode: "NASTELE_RECONCILE", providerOrderId: positive(id) ? String(id) : undefined,
    errorMessage: "Cần đối soát đơn Nastele trước khi xử lý tiếp. Không gửi lại yêu cầu mua." };
}

function delivered(data: Json, productId: number, quantity: number): FulfillmentResult {
  const item = record(Array.isArray(data.items) && data.items.length === 1 ? data.items[0] : null);
  const lines = item.accounts;
  if (!positive(data.orderId) || !positive(data.totalAmount) || !positive(item.unitPrice)
    || data.totalAmount !== item.unitPrice * quantity || item.quantity !== quantity
    || (item.productId != null && item.productId !== productId)
    || !Array.isArray(lines) || lines.length !== quantity
    || lines.some(line => typeof line !== "string" || !line.trim() || /[\r\n]/.test(line))) {
    return reconcile(data.orderId);
  }
  return { success: true, providerOrderId: String(data.orderId),
    deliveryData: { type: "NASTELE_ACCOUNT", content: lines.join("\n") },
    rawResponse: { payment: { amount: data.totalAmount } } };
}

async function poll(checkpoint: Checkpoint): Promise<FulfillmentResult> {
  const { orderId, productId, quantity, startedAt } = checkpoint;
  if (Date.now() - startedAt > 15 * 60_000) return reconcile(orderId);
  try {
    const { status, payload, data } = await request("orders/" + orderId);
    if (payload.requiresSupport === true || data.requiresSupport === true
      || (payload.orderId != null && payload.orderId !== orderId)
      || (data.orderId != null && data.orderId !== orderId)) return reconcile(orderId);
    if (status === 429 || status >= 500) return waiting(checkpoint, 60);
    if (status === 202 && payload.pending === true) return waiting(checkpoint);
    if (status !== 200 || payload.success !== true || data.orderId !== orderId) return reconcile(orderId);
    if (data.status === "pending" || data.status === "processing") return waiting(checkpoint);
    return data.status === "completed" ? delivered(data, productId, quantity) : reconcile(orderId);
  } catch {
    return waiting(checkpoint, 30);
  }
}

export const nasteleProvider: ProductProviderAdapter = {
  code: "NASTELE",
  async fulfillOrder(input) {
    const productId = Number(input.externalProductId);
    const quantity = input.quantity ?? 1;
    const cp = input.checkpoint;
    if (!positive(productId) || String(productId) !== input.externalProductId || !positive(quantity)) return reconcile(cp?.orderId);
    if (cp) {
      if (cp.provider !== "NASTELE" || !positive(cp.orderId) || !positive(cp.startedAt)
        || cp.startedAt > Date.now() + 60_000 || cp.productId !== productId || cp.quantity !== quantity) {
        return reconcile(cp.orderId);
      }
      return poll({ provider: "NASTELE", orderId: cp.orderId, productId, quantity, startedAt: cp.startedAt });
    }

    try {
      const { status, payload, data } = await request("products/" + productId);
      if (status !== 200 || payload.success !== true || data.id !== productId
        || !positive(data.stock) || data.stock < quantity
        || !positive(data.minimumOrderQuantity) || data.minimumOrderQuantity > quantity
        || !positive(data.price) || !Number.isFinite(input.costPrice) || data.price > input.costPrice) {
        return { success: false, errorCode: "NASTELE_QUOTE_CHANGED",
          errorMessage: "Giá, tồn kho hoặc số lượng tối thiểu Nastele không phù hợp. Chưa mua hàng.",
          retryAfterSeconds: status === 429 ? 60 : undefined };
      }
    } catch {
      return { success: false, errorCode: "NASTELE_QUOTE_FAILED",
        errorMessage: "Chưa kiểm tra được sản phẩm Nastele. Chưa mua hàng.", retryAfterSeconds: 30 };
    }

    try {
      const { status, payload, data } = await request("orders", { productId, qty: quantity });
      const id = payload.orderId ?? data.orderId;
      if (payload.requiresSupport === true || data.requiresSupport === true) return reconcile(id);
      if (status === 202 && positive(id) && payload.pending === true) {
        return waiting({ provider: "NASTELE", orderId: id, productId, quantity, startedAt: Date.now() });
      }
      if (status === 201 && payload.success === true) return delivered(data, productId, quantity);
      if (id != null || payload.pending === true || payload.success !== false) return reconcile(id);
      if (status === 402) return { success: false, errorCode: "INSUFFICIENT_PROVIDER_BALANCE",
        errorMessage: "Ví Nastele không đủ tiền. Cần nạp ví trước khi mua." };
      if ([400, 401, 403, 404, 409, 422, 429].includes(status)) {
        return { success: false, errorCode: "NASTELE_HTTP_" + status,
          errorMessage: `Nastele từ chối đơn (HTTP ${status}).`, retryAfterSeconds: status === 429 ? 60 : undefined };
      }
      return reconcile(id);
    } catch {
      return reconcile();
    }
  },
};
