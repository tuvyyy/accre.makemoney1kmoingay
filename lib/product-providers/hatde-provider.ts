import { env } from "@/lib/env";
import type {
  FulfillmentInput,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";

type HatDeOrderItem = {
  id?: unknown;
  data?: unknown;
  parsed_data?: unknown;
  sold_at?: unknown;
};

type HatDeOrderResponse = {
  success?: boolean;
  error?: string;
  message?: string;
  delivered_data?: unknown;
  item_count?: unknown;
  data?: {
    order?: {
      id?: unknown;
      external_order_ref?: unknown;
      status?: unknown;
      product_code?: unknown;
      delivered_data?: unknown;
      item_count?: unknown;
      items?: HatDeOrderItem[];
    };
    items?: HatDeOrderItem[];
    delivered_data?: unknown;
    item_count?: unknown;
  };
};

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);

  try {
    return JSON.parse(text) as HatDeOrderResponse;
  } catch {
    return {
      success: false,
      error: text || `HTTP ${response.status}`,
    } satisfies HatDeOrderResponse;
  }
}

function pickDeliveryContent(payload: HatDeOrderResponse) {
  const deliveredData =
    payload.delivered_data ??
    payload.data?.delivered_data ??
    payload.data?.order?.delivered_data;

  if (typeof deliveredData === "string" && deliveredData.trim()) {
    return deliveredData.trim();
  }

  const items = payload.data?.items ?? payload.data?.order?.items ?? [];
  const lines = items
    .map((item) => item.parsed_data ?? item.data)
    .filter((value): value is string => typeof value === "string" && value.trim() !== "")
    .map((value) => value.trim());

  return lines.join("\n");
}

function customerEmail(input: FulfillmentInput) {
  return input.customerContact.includes("@") ? input.customerContact : undefined;
}

export const hatdeProvider: ProductProviderAdapter = {
  code: "HATDE",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.hatdeApiKey) {
      return {
        success: false,
        errorMessage: "HATDE_API_KEY chưa được cấu hình",
      };
    }

    if (!input.externalProductId) {
      return {
        success: false,
        errorMessage: "Thiếu external_product_id/product_code của HatDeShop",
      };
    }

    const endpoint = new URL("/openapi/v1/orders", env.hatdeApiBaseUrl);
    const body = JSON.stringify({
      product_code: input.externalProductId,
      quantity: input.quantity ?? 1,
      customer_email: customerEmail(input),
      external_order_ref: input.orderCode,
    });

    const response = await secureProviderFetch("HATDE", endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
        "X-API-Key": env.hatdeApiKey,
      },
      body,
    });
    const payload = await parseResponse(response);

    if (!response.ok || !payload.success) {
      return {
        success: false,
        errorMessage:
          payload.error ??
          payload.message ??
          `HatDeShop order failed with HTTP ${response.status}`,
        rawResponse: payload,
      };
    }

    const deliveryContent = pickDeliveryContent(payload);

    if (!deliveryContent) {
      return {
        success: false,
        errorMessage: "HatDeShop đã tạo đơn nhưng chưa trả dữ liệu giao hàng",
        rawResponse: payload,
      };
    }

    const orderId = payload.data?.order?.id;

    return {
      success: true,
      providerOrderId: orderId == null ? undefined : String(orderId),
      deliveryData: {
        type: "HATDE_ACCOUNT",
        content: deliveryContent,
        raw: payload.data ?? payload,
      },
      rawResponse: payload,
    };
  },
};
