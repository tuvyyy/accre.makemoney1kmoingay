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
  detail?: string;
  errorCode?: string;
  orderCode?: string;
  walletCurrency?: string;
  amount?: number;
  balance?: number;
  deliveredAccounts?: DeliveredAccount[];
};

async function parseResponse(response: Response): Promise<PurchaseResponse> {
  const text = await readLimitedProviderText(response);

  try {
    return JSON.parse(text) as PurchaseResponse;
  } catch {
    if (response.ok) {
      throw new Error("LeHaiPremium returned a non-JSON response");
    }

    return {
      success: false,
      detail: text || `LeHaiPremium HTTP ${response.status}`,
    };
  }
}

function deliveryLine(account: DeliveredAccount) {
  return [account.user, account.password, account.verifyEmail]
    .filter((value): value is string | number =>
      (typeof value === "string" && value.trim().length > 0)
      || (typeof value === "number" && Number.isFinite(value)),
    )
    .map((value) => String(value).trim())
    .join("|");
}

function customerEmail(value: string) {
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
    ? normalized
    : undefined;
}

export const lehaiPremiumProvider: ProductProviderAdapter = {
  code: "LEHAI_PREMIUM",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.lehaiPremiumApiEnabled || !env.lehaiPremiumApiKey) {
      return {
        success: false,
        errorCode: "LEHAI_PREMIUM_NOT_CONFIGURED",
        errorMessage: "Kho LeHaiPremium chua duoc cau hinh hoac dang tat",
      };
    }

    if (!input.externalProductId) {
      return {
        success: false,
        errorCode: "LEHAI_PREMIUM_PRODUCT_ID_MISSING",
        errorMessage: "Thieu ma san pham LeHaiPremium",
      };
    }

    const endpoint = new URL(
      "/api/telegram-buyer/purchase",
      env.lehaiPremiumApiBaseUrl,
    );
    const email = customerEmail(input.customerContact);
    const response = await secureProviderFetch("LEHAI_PREMIUM", endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-API-Key": env.lehaiPremiumApiKey,
      },
      body: JSON.stringify({
        product_id: input.externalProductId,
        quantity: input.quantity ?? 1,
        idempotency_key: input.idempotencyKey,
        ...(email ? { customer_email: email } : {}),
      }),
    });
    const payload = await parseResponse(response);

    if (response.status >= 500) {
      throw new Error(
        `${payload.errorCode ?? `LeHaiPremium HTTP ${response.status}`}: ${payload.detail ?? "can doi soat truoc khi thu lai"}`,
      );
    }

    if (!response.ok || payload.success !== true) {
      const providerCode = payload.errorCode
        ?? response.headers.get("x-error-code")
        ?? `LEHAI_PREMIUM_HTTP_${response.status}`;
      return {
        success: false,
        errorCode: providerCode === "INSUFFICIENT_BALANCE"
          ? "INSUFFICIENT_PROVIDER_BALANCE"
          : providerCode,
        errorMessage: payload.detail ?? providerCode,
        rawResponse: payload,
      };
    }

    const lines = Array.isArray(payload.deliveredAccounts)
      ? payload.deliveredAccounts.map(deliveryLine).filter(Boolean)
      : [];

    if (!payload.orderCode || lines.length === 0) {
      throw new Error(
        "LeHaiPremium accepted the purchase without complete delivery data; review before retrying",
      );
    }

    return {
      success: true,
      providerOrderId: payload.orderCode,
      deliveryData: {
        type: "LEHAI_PREMIUM_ACCOUNT",
        content: [...new Set(lines)].join("\n"),
        raw: payload,
      },
      rawResponse: payload,
    };
  },
};
