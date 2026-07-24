import { env } from "@/lib/env";
import type {
  FulfillmentInput,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";

type CanBoSoDeliveredAccount = {
  productItemId?: unknown;
  user?: unknown;
  password?: unknown;
  verifyEmail?: unknown;
  deliveredAt?: unknown;
};

type CanBoSoPurchaseResponse = {
  success?: boolean;
  lang?: string;
  message?: string;
  orderCode?: string;
  productType?: string;
  productTypeRaw?: string;
  quantity?: number;
  finalQuantity?: number;
  amount?: number;
  amountText?: string;
  balance?: number;
  balanceText?: string;
  deliveredAccounts?: CanBoSoDeliveredAccount[];
};

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);

  try {
    return JSON.parse(text) as CanBoSoPurchaseResponse;
  } catch {
    return {
      success: false,
      message: text || `HTTP ${response.status}`,
    } satisfies CanBoSoPurchaseResponse;
  }
}

function accountToLine(account: CanBoSoDeliveredAccount) {
  const user = typeof account.user === "string" ? account.user.trim() : "";
  const password =
    typeof account.password === "string" ? account.password.trim() : "";
  const verifyEmail =
    typeof account.verifyEmail === "string" ? account.verifyEmail.trim() : "";

  return [user, password, verifyEmail].filter(Boolean).join("|");
}

function getDeliveryContent(payload: CanBoSoPurchaseResponse) {
  const lines = Array.isArray(payload.deliveredAccounts)
    ? payload.deliveredAccounts.map(accountToLine).filter(Boolean)
    : [];

  if (lines.length > 0) {
    return lines.join("\n");
  }

  return payload.orderCode
    ? `Đơn CanBoSo: ${payload.orderCode}`
    : "CanBoSo đã mua thành công nhưng response chưa có account.";
}

function customerEmail(input: FulfillmentInput) {
  return input.customerContact.includes("@") ? input.customerContact : undefined;
}

export const canbosoProvider: ProductProviderAdapter = {
  code: "CANBOSO",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.canbosoApiKey) {
      return {
        success: false,
        errorMessage: "CANBOSO_API_KEY chưa được cấu hình",
      };
    }

    if (!input.externalProductId) {
      return {
        success: false,
        errorMessage: "Thiếu product_id của CanBoSo",
      };
    }

    const endpoint = new URL("/api/telegram-buyer/purchase", env.canbosoApiBaseUrl);
    const body = JSON.stringify({
      key: env.canbosoApiKey,
      product_id: input.externalProductId,
      quantity: 1,
      customer_email: customerEmail(input),
    });

    const response = await secureProviderFetch("CANBOSO", endpoint, {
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
          payload.message ?? `CanBoSo purchase failed with HTTP ${response.status}`,
        rawResponse: payload,
      };
    }

    return {
      success: true,
      providerOrderId: payload.orderCode,
      deliveryData: {
        type: "CANBOSO_ACCOUNT",
        content: getDeliveryContent(payload),
        raw: payload,
      },
      rawResponse: payload,
    };
  },
};
