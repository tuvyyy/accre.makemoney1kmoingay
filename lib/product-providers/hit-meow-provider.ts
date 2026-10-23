import { env } from "@/lib/env";
import {
  readLimitedProviderText,
  secureProviderFetch,
} from "@/lib/product-providers/security";
import type {
  FulfillmentInput,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";

type DeliveredAccount = {
  user?: unknown;
  password?: unknown;
  verifyEmail?: unknown;
};

type PurchaseResponse = {
  success?: boolean;
  code?: string;
  message?: string;
  orderCode?: string;
  balance?: number;
  amount?: number;
  deliveredAccounts?: DeliveredAccount[];
};

async function parseResponse(response: Response): Promise<PurchaseResponse> {
  const text = await readLimitedProviderText(response);

  try {
    return JSON.parse(text) as PurchaseResponse;
  } catch {
    if (response.ok) {
      throw new Error("Hit Meow returned a non-JSON response");
    }

    return { success: false, message: text || `Hit Meow HTTP ${response.status}` };
  }
}

function accountLine(account: DeliveredAccount) {
  const values = [account.user, account.password, account.verifyEmail]
    .filter((value): value is string | number =>
      (typeof value === "string" && value.trim().length > 0) ||
      (typeof value === "number" && Number.isFinite(value)),
    )
    .map((value) => String(value).trim());

  return values.join("|");
}

export const hitMeowProvider: ProductProviderAdapter = {
  code: "HIT_MEOW",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.hitMeowApiEnabled || !env.hitMeowApiKey) {
      return {
        success: false,
        errorMessage: "Kho Hit Meow chưa được cấu hình hoặc đang tắt",
      };
    }

    if (!input.externalProductId) {
      return {
        success: false,
        errorMessage: "Thiếu mã sản phẩm Hit Meow",
      };
    }

    const endpoint = new URL(
      "/api/v2/telegram-buyer/purchase",
      env.hitMeowApiBaseUrl,
    );
    const response = await secureProviderFetch("HIT_MEOW", endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({
        key: env.hitMeowApiKey,
        product_id: input.externalProductId,
        quantity: input.quantity ?? 1,
      }),
    });

    if (response.status >= 500) {
      throw new Error(
        `Hit Meow HTTP ${response.status}; cần đối soát trước khi thử lại`,
      );
    }

    const payload = await parseResponse(response);

    if (!response.ok || payload.success !== true) {
      const retryAfter = response.headers.get("retry-after");
      const retryNote = response.status === 429 && retryAfter
        ? `; thử lại sau ${retryAfter} giây`
        : "";

      return {
        success: false,
        errorMessage:
          `${payload.message ?? payload.code ?? `Hit Meow HTTP ${response.status}`}${retryNote}`,
        rawResponse: payload,
      };
    }

    const lines = Array.isArray(payload.deliveredAccounts)
      ? payload.deliveredAccounts.map(accountLine).filter(Boolean)
      : [];

    if (!payload.orderCode || lines.length === 0) {
      throw new Error(
        "Hit Meow đã nhận đơn nhưng chưa trả đủ dữ liệu; cần đối soát trước khi thử lại",
      );
    }

    return {
      success: true,
      providerOrderId: payload.orderCode,
      deliveryData: {
        type: "HIT_MEOW_ACCOUNT",
        content: [...new Set(lines)].join("\n"),
        raw: payload,
      },
      rawResponse: payload,
    };
  },
};
