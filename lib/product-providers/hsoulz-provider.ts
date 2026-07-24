import { env } from "@/lib/env";
import type {
  FulfillmentInput,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";

type HsoulzDeliveredAccount = {
  productItemId?: unknown;
  user?: unknown;
  password?: unknown;
  verifyEmail?: unknown;
  deliveredAt?: unknown;
};

type HsoulzPurchaseResponse = {
  success?: boolean;
  message?: string;
  orderCode?: string;
  productType?: string;
  quantity?: number;
  amount?: number;
  deliveredAccounts?: HsoulzDeliveredAccount[];
};

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);

  try {
    return JSON.parse(text) as HsoulzPurchaseResponse;
  } catch {
    return {
      success: false,
      message: text || `HTTP ${response.status}`,
    } satisfies HsoulzPurchaseResponse;
  }
}

function accountToLine(account: HsoulzDeliveredAccount) {
  const user = typeof account.user === "string" ? account.user.trim() : "";
  const password =
    typeof account.password === "string" ? account.password.trim() : "";
  const verifyEmail =
    typeof account.verifyEmail === "string" ? account.verifyEmail.trim() : "";

  return [user, password, verifyEmail].filter(Boolean).join("|");
}

function getDeliveryContent(payload: HsoulzPurchaseResponse) {
  const lines = Array.isArray(payload.deliveredAccounts)
    ? payload.deliveredAccounts.map(accountToLine).filter(Boolean)
    : [];

  if (lines.length > 0) {
    return lines.join("\n");
  }

  return payload.orderCode
    ? `Đơn Hsoulz: ${payload.orderCode}`
    : "Hsoulz đã mua thành công nhưng response chưa có account.";
}

function customerEmail(input: FulfillmentInput) {
  return input.customerContact.includes("@") ? input.customerContact : undefined;
}

export const hsoulzProvider: ProductProviderAdapter = {
  code: "HSOULZ",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.hsoulzApiEnabled) {
      return {
        success: false,
        errorMessage: "HSOULZ_API_ENABLED đang tắt",
      };
    }

    if (!env.hsoulzApiBaseUrl || !env.hsoulzApiKey) {
      return {
        success: false,
        errorMessage: "HSOULZ_API_BASE_URL hoặc HSOULZ_API_KEY chưa được cấu hình",
      };
    }

    if (/^https?:\/\/t\.me\//i.test(env.hsoulzApiBaseUrl.trim())) {
      return {
        success: false,
        errorMessage:
          "HSOULZ_API_BASE_URL khong duoc la link bot Telegram t.me. Can domain API dang https://domain.com",
      };
    }

    if (!input.externalProductId) {
      return {
        success: false,
        errorMessage: "Thiếu product_id của Hsoulz",
      };
    }

    const endpoint = new URL("/api/telegram-buyer/purchase", env.hsoulzApiBaseUrl);
    const body = JSON.stringify({
      key: env.hsoulzApiKey,
      product_id: input.externalProductId,
      quantity: 1,
      customer_email: customerEmail(input),
    });

    const response = await secureProviderFetch("HSOULZ", endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body,
    });
    const payload = await parseResponse(response);

    if (!response.ok || !payload.success) {
      return {
        success: false,
        errorMessage:
          payload.message ?? `Hsoulz purchase failed with HTTP ${response.status}`,
        rawResponse: payload,
      };
    }

    return {
      success: true,
      providerOrderId: payload.orderCode,
      deliveryData: {
        type: "HSOULZ_ACCOUNT",
        content: getDeliveryContent(payload),
        raw: payload,
      },
      rawResponse: payload,
    };
  },
};
