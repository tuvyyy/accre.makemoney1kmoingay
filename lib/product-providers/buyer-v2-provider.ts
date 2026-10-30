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
  code?: string;
  lang?: string;
  message?: string;
  order?: {
    orderCode?: string;
    status?: string;
    productId?: string;
    productName?: string;
    productType?: string;
    quantity?: number;
    bonusQuantity?: number;
    finalQuantity?: number;
  };
  payment?: {
    amount?: number;
    amountText?: string;
    balance?: number;
    balanceText?: string;
    currency?: string;
  };
  delivery?: {
    accounts?: CanBoSoDeliveredAccount[];
  };
  rateLimit?: {
    retryAfter?: number;
  };
  // Legacy fields are kept so an in-flight response from the previous API
  // shape can still be reconciled safely.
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

function getDeliveryContent(payload: CanBoSoPurchaseResponse, name: string) {
  const accounts = payload.delivery?.accounts ?? payload.deliveredAccounts;
  const lines = Array.isArray(accounts)
    ? accounts.map(accountToLine).filter(Boolean)
    : [];

  if (lines.length > 0) {
    return lines.join("\n");
  }

  const orderCode = payload.order?.orderCode ?? payload.orderCode;

  return orderCode
    ? `Đơn ${name}: ${orderCode}`
    : `Shop ${name} đã mua thành công nhưng response chưa có account.`;
}

function retryAfterSeconds(response: Response, payload: CanBoSoPurchaseResponse) {
  const headerValue = Number(response.headers.get("retry-after"));
  const payloadValue = Number(payload.rateLimit?.retryAfter);
  const value = Number.isFinite(headerValue) && headerValue > 0
    ? headerValue
    : payloadValue;

  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : undefined;
}

function customerEmail(input: FulfillmentInput) {
  return input.customerContact.includes("@") ? input.customerContact : undefined;
}

export function createBuyerV2Provider({ code, name, apiKey, baseUrl }: { code: string; name: string; apiKey: string; baseUrl: string }): ProductProviderAdapter {
  return {
    code,
    async fulfillOrder(input: FulfillmentInput) {
      if (!apiKey) {
        return {
          success: false,
          errorMessage: `${code}_API_KEY chưa được cấu hình`,
        };
      }

      if (!input.externalProductId) {
        return {
          success: false,
          errorMessage: `Thiếu product_id của shop ${name}`,
        };
      }

      const endpoint = new URL(
        "/api/v2/telegram-buyer/purchase",
        baseUrl,
      );
      const body = JSON.stringify({
        key: apiKey,
        product_id: input.externalProductId,
        quantity: input.quantity ?? 1,
        customer_email: customerEmail(input),
      });

      const response = await secureProviderFetch(code, endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "Idempotency-Key": input.idempotencyKey,
        },
        body,
      });

      // Once a purchase request reaches the provider, a server/transport failure
      // is ambiguous. The worker must reconcile it instead of buying twice.
      if (response.status >= 500) {
        throw new Error(
          `Shop ${name} HTTP ${response.status}; cần đối soát trước khi thử lại`,
        );
      }

      const payload = await parseResponse(response);

      if (!response.ok || !payload.success) {
        const retryAfter = response.status === 429
          ? retryAfterSeconds(response, payload)
          : undefined;

        return {
          success: false,
          errorCode: payload.code,
          errorMessage:
            `${payload.message ?? payload.code ?? `Shop ${name} purchase failed with HTTP ${response.status}`}`
            + (retryAfter ? `; thử lại sau ${retryAfter} giây` : ""),
          retryAfterSeconds: retryAfter,
          rawResponse: payload,
        };
      }

      const providerOrderId = payload.order?.orderCode ?? payload.orderCode;
      const accounts = payload.delivery?.accounts ?? payload.deliveredAccounts;
      const hasDelivery = Array.isArray(accounts)
        && accounts.some((account) => accountToLine(account));

      if (!providerOrderId || !hasDelivery) {
        throw new Error(
          `Shop ${name} đã nhận đơn nhưng chưa trả đủ dữ liệu; cần đối soát trước khi thử lại`,
        );
      }

      return {
        success: true,
        providerOrderId,
        deliveryData: {
          type: `${code}_ACCOUNT`,
          content: getDeliveryContent(payload, name),
          raw: payload,
        },
        rawResponse: payload,
      };
    },
  };
}
