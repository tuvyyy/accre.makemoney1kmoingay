import { env } from "@/lib/env";
import type {
  FulfillmentInput,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";
import { buyerAccountLines, type BuyerPurchaseResponse } from "@/lib/product-providers/blackhatworld-response";

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);

  try {
    return JSON.parse(text) as BuyerPurchaseResponse;
  } catch {
    return {
      success: false,
      message: text || `HTTP ${response.status}`,
    } satisfies BuyerPurchaseResponse;
  }
}

function getDeliveryContent(payload: BuyerPurchaseResponse) {
  const lines = buyerAccountLines(payload);

  if (lines.length > 0) {
    return lines.join("\n");
  }

  return payload.orderCode
    ? `Đơn BlackHatWorld: ${payload.orderCode}`
    : "BlackHatWorld đã mua thành công nhưng response chưa có account.";
}

function customerEmail(input: FulfillmentInput) {
  return input.customerContact.includes("@") ? input.customerContact : undefined;
}

export const blackhatworldProvider: ProductProviderAdapter = {
  code: "BLACKHATWORLD",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.buyerApiEnabled) {
      return {
        success: false,
        errorMessage: "BUYER_API_ENABLED đang tắt",
      };
    }

    if (!env.buyerApiKey) {
      return {
        success: false,
        errorMessage: "BUYER_API_KEY chưa được cấu hình",
      };
    }

    if (!input.externalProductId) {
      return {
        success: false,
        errorMessage: "Thiếu product_id của BlackHatWorld",
      };
    }

    const endpoint = new URL("/api/telegram-buyer/purchase", env.buyerApiUrl);
    const body = JSON.stringify({
      key: env.buyerApiKey,
      product_id: input.externalProductId,
      quantity: input.quantity ?? 1,
      lang: "vi",
      customer_email: customerEmail(input),
    });

    const response = await secureProviderFetch("BLACKHATWORLD", endpoint, {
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
          payload.message ??
          `BlackHatWorld purchase failed with HTTP ${response.status}`,
        rawResponse: payload,
      };
    }

    return {
      success: true,
      providerOrderId: payload.orderCode,
      deliveryData: {
        type: "BLACKHATWORLD_ACCOUNT",
        content: getDeliveryContent(payload),
        raw: payload,
      },
      rawResponse: payload,
    };
  },
};
