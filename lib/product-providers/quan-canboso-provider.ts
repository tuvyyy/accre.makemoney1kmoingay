import { env } from "@/lib/env";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";
import type { FulfillmentInput, ProductProviderAdapter } from "@/lib/product-providers/types";

type DeliveredAccount = {
  user?: unknown;
  password?: unknown;
  verifyEmail?: unknown;
};

type PurchaseResponse = {
  success?: boolean;
  message?: string;
  orderCode?: string;
  deliveredAccounts?: DeliveredAccount[];
  workspaceInviteStatus?: unknown;
};

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);
  try {
    return JSON.parse(text) as PurchaseResponse;
  } catch {
    if (response.ok) throw new Error("Kho Quân trả response không phải JSON");
    return { success: false, message: text || `HTTP ${response.status}` };
  }
}

function deliveryContent(payload: PurchaseResponse) {
  const lines = (payload.deliveredAccounts ?? [])
    .map((account) => [account.user, account.password, account.verifyEmail]
      .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
      .map((value) => value.trim())
      .join("|"))
    .filter(Boolean);

  if (lines.length) return lines.join("\n");
  if (payload.workspaceInviteStatus && payload.orderCode) {
    return `Đơn Kho Quân ${payload.orderCode}: ${String(payload.workspaceInviteStatus)}`;
  }
  return payload.orderCode ? `Đơn Kho Quân: ${payload.orderCode}` : "Kho Quân đã nhận đơn.";
}

export const quanCanbosoProvider: ProductProviderAdapter = {
  code: "QUAN_CANBOSO",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.quanCanbosoApiEnabled || !env.quanCanbosoApiKey) {
      return { success: false, errorMessage: "Kho Quân chưa được cấu hình hoặc đang tắt" };
    }
    if (!input.externalProductId) {
      return { success: false, errorMessage: "Thiếu product_id của Kho Quân" };
    }

    const endpoint = new URL("/api/telegram-buyer/purchase", env.quanCanbosoApiBaseUrl);
    const response = await secureProviderFetch("QUAN_CANBOSO", endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
      body: JSON.stringify({
        key: env.quanCanbosoApiKey,
        product_id: input.externalProductId,
        quantity: 1,
        customer_email: input.customerContact.includes("@") ? input.customerContact : undefined,
      }),
    });

    if (response.status >= 500) throw new Error(`Kho Quân HTTP ${response.status}; cần đối soát trước khi retry`);
    const payload = await parseResponse(response);
    if (!response.ok || !payload.success) {
      return { success: false, errorMessage: payload.message ?? `Kho Quân HTTP ${response.status}`, rawResponse: payload };
    }

    return {
      success: true,
      providerOrderId: payload.orderCode,
      deliveryData: { type: "QUAN_CANBOSO_ACCOUNT", content: deliveryContent(payload), raw: payload },
      rawResponse: payload,
    };
  },
};
