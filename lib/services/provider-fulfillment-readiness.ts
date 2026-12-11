import "server-only";
import { env } from "@/lib/env";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";

export type ProviderFulfillmentState = {
  provider_api_enabled?: boolean | string | null;
  provider_balance_status?: string | null;
  provider_circuit_open_until?: Date | string | null;
  provider_code?: string | null;
  provider_health_status?: string | null;
  provider_is_active?: boolean | null;
};

export type ProviderFulfillmentBlock = {
  code: "AUTOMATION_DISABLED" | "PROVIDER_DISABLED" | "PROVIDER_NOT_ALLOWED" | "PROVIDER_UNAVAILABLE" | "WALLET_LOW";
  message: string;
};

function apiEnabled(value: ProviderFulfillmentState["provider_api_enabled"]) {
  if (typeof value === "boolean") return value;
  return String(value ?? "true").toLowerCase() !== "false";
}

export function getProviderFulfillmentBlock(
  state: ProviderFulfillmentState,
  options: { ignoreWalletLow?: boolean } = {},
): ProviderFulfillmentBlock | null {
  const providerCode = state.provider_code?.trim().toUpperCase() ?? "";

  if (isProviderDisconnected(providerCode)) {
    return { code: "PROVIDER_DISABLED", message: "Kết nối API kho này đã được gỡ. Đơn cũ cần admin xử lý thủ công." };
  }

  if (!env.providerFulfillmentEnabled) {
    return { code: "AUTOMATION_DISABLED", message: "Giao hàng tự động đang tạm dừng; đơn cần admin xử lý." };
  }
  if (!providerCode || state.provider_is_active === false || !apiEnabled(state.provider_api_enabled)) {
    return { code: "PROVIDER_DISABLED", message: "Kho đang tạm dừng giao tự động; đơn cần admin xử lý." };
  }
  if (env.providerFulfillmentAllowedCodes.length > 0 && !env.providerFulfillmentAllowedCodes.includes(providerCode)) {
    return { code: "PROVIDER_NOT_ALLOWED", message: "Kho chưa được bật giao tự động; đơn cần admin xử lý." };
  }
  if (!options.ignoreWalletLow && state.provider_balance_status?.toUpperCase() === "LOW") {
    return { code: "WALLET_LOW", message: "Ví kho không đủ; cần nạp ví hoặc giao thủ công cho khách." };
  }

  const circuitOpenUntil = state.provider_circuit_open_until
    ? new Date(state.provider_circuit_open_until).getTime()
    : 0;
  const now = Date.now();
  const isCircuitOpen = Number.isFinite(circuitOpenUntil) && circuitOpenUntil > now;
  const isManualHardFail =
    state.provider_health_status?.toUpperCase() === "FAIL"
    && (!state.provider_circuit_open_until || !Number.isFinite(circuitOpenUntil));
  if (isCircuitOpen || isManualHardFail) {
    return { code: "PROVIDER_UNAVAILABLE", message: "Kho đang gián đoạn; đơn cần admin xử lý." };
  }

  return null;
}
