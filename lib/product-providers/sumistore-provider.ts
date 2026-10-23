import { createHmac, randomUUID } from "node:crypto";
import { env } from "@/lib/env";
import type {
  FulfillmentInput,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";
import {
  sumistoreDeliveryContent,
  type SumistoreAccount,
} from "@/lib/product-providers/sumistore-response";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";

type SumistoreBuyResponse = {
  success?: boolean;
  code?: string;
  message?: string;
  error?: string;
  current_balance?: number;
  missing_amount?: number;
  order_code?: string;
  product?: unknown;
  quantity?: number;
  pricing?: {
    total_amount?: number;
    unit_price?: number;
  };
  accounts?: SumistoreAccount[];
  raw_accounts?: unknown[];
  owner?: unknown;
};

function signRequest({
  apiId,
  timestamp,
  nonce,
  body,
}: {
  apiId: string;
  timestamp: number;
  nonce: string;
  body: string;
}) {
  return createHmac("sha256", apiId)
    .update(`${timestamp}|${nonce}|${body}`, "utf8")
    .digest("hex");
}

function getDeliveryContent(payload: SumistoreBuyResponse) {
  const content = sumistoreDeliveryContent(payload);

  if (content) return content;

  return payload.order_code
    ? `Đơn Sumistore: ${payload.order_code}`
    : "Sumistore đã mua thành công nhưng response chưa có account.";
}

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);

  try {
    return JSON.parse(text) as SumistoreBuyResponse;
  } catch {
    return {
      success: false,
      code: "INVALID_JSON_RESPONSE",
      message: text || `HTTP ${response.status}`,
    } satisfies SumistoreBuyResponse;
  }
}

function insufficientBalanceMessage(payload: SumistoreBuyResponse) {
  if (payload.code !== "INSUFFICIENT_BALANCE") return null;

  const balance = Number(payload.current_balance);
  const required = Number(payload.pricing?.total_amount ?? payload.pricing?.unit_price);
  const missing = Number(payload.missing_amount);
  const parts = [
    Number.isFinite(balance) ? `Ví Sumistore còn ${balance.toLocaleString("vi-VN")}đ` : "Ví Sumistore không đủ",
    Number.isFinite(required) ? `giá kho hiện tại ${required.toLocaleString("vi-VN")}đ` : "",
    Number.isFinite(missing) ? `thiếu ${missing.toLocaleString("vi-VN")}đ` : "",
  ].filter(Boolean);

  return parts.join(", ");
}

export const sumistoreProvider: ProductProviderAdapter = {
  code: "SUMISTORE",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.sumistoreApiId) {
      return {
        success: false,
        errorMessage: "SUMISTORE_API_ID chưa được cấu hình",
      };
    }

    if (!input.externalProductId) {
      return {
        success: false,
        errorMessage: "Thiếu external_product_id của sản phẩm nguồn",
      };
    }

    const endpoint = new URL("/api/tele-product/buy", env.sumistoreApiBaseUrl);
    const body = JSON.stringify({
      id: input.externalProductId,
      quantity: input.quantity ?? 1,
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const nonce = randomUUID().replaceAll("-", "");
    const signature = signRequest({
      apiId: env.sumistoreApiId,
      timestamp,
      nonce,
      body,
    });

    const response = await secureProviderFetch("SUMISTORE", endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
        "X-Tele-API-ID": env.sumistoreApiId,
        "X-Timestamp": String(timestamp),
        "X-Nonce": nonce,
        "X-Signature": signature,
      },
      body,
    });
    const payload = await parseResponse(response);

    if (!response.ok || !payload.success) {
      return {
        success: false,
        errorMessage:
          insufficientBalanceMessage(payload) ??
          payload.message ??
          payload.error ??
          `Sumistore buy failed with HTTP ${response.status}`,
        rawResponse: payload,
      };
    }

    const deliveryContent = getDeliveryContent(payload);

    return {
      success: true,
      providerOrderId: payload.order_code,
      deliveryData: {
        type: "SUMISTORE_ACCOUNT",
        content: deliveryContent,
        raw: {
          orderCode: payload.order_code,
          product: payload.product,
          quantity: payload.quantity,
          pricing: payload.pricing,
          accounts: payload.accounts,
          rawAccounts: payload.raw_accounts,
        },
      },
      rawResponse: payload,
    };
  },
};
