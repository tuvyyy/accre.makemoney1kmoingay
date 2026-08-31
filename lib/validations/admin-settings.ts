import type { AppSettings } from "@/types";

const ALLOWED_FIELDS = new Set([
  "maintenance_mode",
  "maintenance_message",
  "allow_new_orders",
  "allow_order_lookup",
  "reason",
]);

export type AdminSettingsInput = AppSettings & { reason: string };
export type AdminSettingsFieldErrors = Partial<Record<keyof AdminSettingsInput, string>>;

export type AdminSettingsValidationResult =
  | { ok: true; data: AdminSettingsInput }
  | { ok: false; errors: AdminSettingsFieldErrors; message: string };

export function validateAdminSettingsInput(input: unknown): AdminSettingsValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: {}, message: "Dữ liệu cài đặt không hợp lệ." };
  }

  const record = input as Record<string, unknown>;
  if (Object.keys(record).some((key) => !ALLOWED_FIELDS.has(key))) {
    return { ok: false, errors: {}, message: "Dữ liệu chứa trường không được hỗ trợ." };
  }

  const errors: AdminSettingsFieldErrors = {};
  const maintenanceMessage = typeof record.maintenance_message === "string"
    ? record.maintenance_message.trim()
    : "";
  const reason = typeof record.reason === "string" ? record.reason.trim() : "";

  for (const key of ["maintenance_mode", "allow_new_orders", "allow_order_lookup"] as const) {
    if (typeof record[key] !== "boolean") errors[key] = "Trạng thái không hợp lệ.";
  }
  if (maintenanceMessage.length < 5 || maintenanceMessage.length > 200) {
    errors.maintenance_message = "Thông báo phải có từ 5 đến 200 ký tự.";
  }
  if (reason.length < 5 || reason.length > 300) {
    errors.reason = "Lý do thay đổi phải có từ 5 đến 300 ký tự.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, message: Object.values(errors)[0] ?? "Dữ liệu cài đặt không hợp lệ." };
  }

  return {
    ok: true,
    data: {
      maintenance_mode: record.maintenance_mode as boolean,
      maintenance_message: maintenanceMessage,
      allow_new_orders: record.allow_new_orders as boolean,
      allow_order_lookup: record.allow_order_lookup as boolean,
      reason,
    },
  };
}
