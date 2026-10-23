import { env } from "@/lib/env";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";
import type { FulfillmentInput, ProductProviderAdapter } from "@/lib/product-providers/types";

type OrderData = {
  orderCode?: string;
  status?: string;
  items?: unknown[];
};

type OrderResponse = {
  success?: boolean;
  code?: string;
  error?: string;
  data?: OrderData;
};

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);
  try {
    return JSON.parse(text) as OrderResponse;
  } catch {
    if (response.ok) throw new Error("GPT Giá Rẻ trả response không phải JSON");
    return { success: false, error: text || `HTTP ${response.status}` };
  }
}

function itemLine(item: unknown) {
  if (typeof item === "string") return item.trim();
  if (!item || typeof item !== "object" || Array.isArray(item)) return "";
  const record = item as Record<string, unknown>;
  return [record.user, record.email, record.username, record.password, record.content]
    .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    .map((value) => value.trim())
    .join("|");
}

export const gptGiaReProvider: ProductProviderAdapter = {
  code: "GPT_GIA_RE",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.gptGiaReApiEnabled || !env.gptGiaReApiKey) {
      return { success: false, errorMessage: "GPT Giá Rẻ chưa được cấu hình hoặc đang tắt" };
    }
    if (!input.externalProductId) {
      return { success: false, errorMessage: "Thiếu productId của GPT Giá Rẻ" };
    }

    const endpoint = new URL(`${env.gptGiaReApiBaseUrl.replace(/\/+$/, "")}/orders`);
    const response = await secureProviderFetch("GPT_GIA_RE", endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": env.gptGiaReApiKey,
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({ productId: input.externalProductId, quantity: input.quantity ?? 1 }),
    });

    if (response.status >= 500) throw new Error(`GPT Giá Rẻ HTTP ${response.status}; cần đối soát trước khi retry`);
    const payload = await parseResponse(response);
    if (!response.ok || !payload.success) {
      return {
        success: false,
        errorMessage: payload.error ?? payload.code ?? `GPT Giá Rẻ HTTP ${response.status}`,
        rawResponse: payload,
      };
    }

    const lines = (payload.data?.items ?? []).map(itemLine).filter(Boolean);
    if (!payload.data?.orderCode || !lines.length) {
      throw new Error("GPT Giá Rẻ đã nhận đơn nhưng chưa trả đủ nội dung; cần đối soát");
    }

    return {
      success: true,
      providerOrderId: payload.data.orderCode,
      deliveryData: { type: "GPT_GIA_RE_ITEMS", content: lines.join("\n"), raw: payload.data },
      rawResponse: payload,
    };
  },
};
