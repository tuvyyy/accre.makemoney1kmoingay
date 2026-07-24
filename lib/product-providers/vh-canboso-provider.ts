import { env } from "@/lib/env";
import { readLimitedProviderText, secureProviderFetch } from "@/lib/product-providers/security";
import type { FulfillmentInput, ProductProviderAdapter } from "@/lib/product-providers/types";

type DeliveredAccount = { user?: unknown; password?: unknown; verifyEmail?: unknown };
type PurchaseResponse = {
  success?: boolean;
  message?: string;
  orderCode?: string;
  deliveredAccounts?: DeliveredAccount[];
  workspaceInviteStatus?: unknown;
};

async function parseResponse(response: Response) {
  const text = await readLimitedProviderText(response);
  try { return JSON.parse(text) as PurchaseResponse; }
  catch {
    if (response.ok) throw new Error("Kho VH trả response không phải JSON");
    return { success: false, message: text || `HTTP ${response.status}` };
  }
}

function deliveryContent(payload: PurchaseResponse) {
  const lines = (payload.deliveredAccounts ?? [])
    .map((account) => [account.user, account.password, account.verifyEmail]
      .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
      .map((value) => value.trim()).join("|"))
    .filter(Boolean);
  if (lines.length) return lines.join("\n");
  if (payload.workspaceInviteStatus && payload.orderCode) return `Đơn Kho VH ${payload.orderCode}: ${String(payload.workspaceInviteStatus)}`;
  return payload.orderCode ? `Đơn Kho VH: ${payload.orderCode}` : "Kho VH đã nhận đơn.";
}

export const vhCanbosoProvider: ProductProviderAdapter = {
  code: "VH_CANBOSO",
  async fulfillOrder(input: FulfillmentInput) {
    if (!env.vhCanbosoApiEnabled || !env.vhCanbosoApiKey) return { success: false, errorMessage: "Kho VH chưa được cấu hình hoặc đang tắt" };
    if (!input.externalProductId) return { success: false, errorMessage: "Thiếu product_id của Kho VH" };

    const endpoint = new URL("/api/telegram-buyer/purchase", env.vhCanbosoApiBaseUrl);
    const response = await secureProviderFetch("VH_CANBOSO", endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
      body: JSON.stringify({
        key: env.vhCanbosoApiKey,
        product_id: input.externalProductId,
        quantity: 1,
        customer_email: input.customerContact.includes("@") ? input.customerContact : undefined,
      }),
    });
    if (response.status >= 500) throw new Error(`Kho VH HTTP ${response.status}; cần đối soát trước khi thử lại`);
    const payload = await parseResponse(response);
    if (!response.ok || !payload.success) return { success: false, errorMessage: payload.message ?? `Kho VH HTTP ${response.status}`, rawResponse: payload };
    return {
      success: true,
      providerOrderId: payload.orderCode,
      deliveryData: { type: "VH_CANBOSO_ACCOUNT", content: deliveryContent(payload), raw: payload },
      rawResponse: payload,
    };
  },
};
