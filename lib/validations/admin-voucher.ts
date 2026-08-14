import { parseMoneyInput } from "@/lib/money";
import { normalizeVoucherCode } from "@/lib/services/voucher-service";
import type { AdminVoucherInput, VoucherDiscountType } from "@/types";

const ALLOWED_FIELDS = new Set([
  "code", "discount_type", "discount_value", "max_discount_amount",
  "min_order_amount", "starts_at", "ends_at", "usage_limit_total",
  "usage_limit_per_customer", "is_active",
]);

export type AdminVoucherFieldErrors = Partial<Record<keyof AdminVoucherInput, string>>;

export type AdminVoucherValidationResult =
  | { ok: true; data: AdminVoucherInput }
  | { ok: false; errors: AdminVoucherFieldErrors; message: string };

export function validateAdminVoucherUsageRules(input: {
  activeUsage: number;
  codeChanged: boolean;
  usageLimitTotal: number | null;
}) {
  const errors: AdminVoucherFieldErrors = {};
  if (input.codeChanged && input.activeUsage > 0) {
    errors.code = "Mã đã được sử dụng nên không thể đổi.";
  }
  if (input.usageLimitTotal !== null && input.usageLimitTotal < input.activeUsage) {
    errors.usage_limit_total = `Tổng lượt không thể thấp hơn ${input.activeUsage} lượt đang sử dụng.`;
  }
  return errors;
}

function optionalMoney(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  return parseMoneyInput(value);
}

function positiveInteger(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function optionalDate(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return undefined;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? undefined : new Date(timestamp).toISOString();
}

export function validateAdminVoucherInput(input: unknown): AdminVoucherValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: {}, message: "Dữ liệu mã giảm giá không hợp lệ." };
  }
  const record = input as Record<string, unknown>;
  if (Object.keys(record).some((key) => !ALLOWED_FIELDS.has(key))) {
    return { ok: false, errors: {}, message: "Dữ liệu chứa trường không được hỗ trợ." };
  }

  const errors: AdminVoucherFieldErrors = {};
  const rawCode = typeof record.code === "string" ? record.code.trim() : "";
  const code = normalizeVoucherCode(rawCode);
  if (!code) errors.code = "Mã chỉ được chứa 3–32 ký tự chữ, số, dấu - và _.";

  const discountType = record.discount_type as VoucherDiscountType;
  if (discountType !== "FIXED" && discountType !== "PERCENT") {
    errors.discount_type = "Vui lòng chọn loại giảm giá.";
  }

  let discountValue: number | null = null;
  if (discountType === "FIXED") {
    discountValue = parseMoneyInput(record.discount_value);
    if (discountValue === null || discountValue <= 0) {
      errors.discount_value = "Số tiền giảm phải lớn hơn 0đ.";
    }
  } else if (discountType === "PERCENT") {
    const parsed = typeof record.discount_value === "number"
      ? record.discount_value
      : Number(record.discount_value);
    discountValue = Number.isFinite(parsed) ? parsed : null;
    if (discountValue === null || discountValue <= 0 || discountValue > 100) {
      errors.discount_value = "Phần trăm giảm phải từ 1 đến 100.";
    }
  }

  const maxDiscountAmount = discountType === "PERCENT"
    ? optionalMoney(record.max_discount_amount)
    : null;
  if (discountType === "PERCENT" && record.max_discount_amount != null
    && record.max_discount_amount !== ""
    && (maxDiscountAmount === null || maxDiscountAmount <= 0)) {
    errors.max_discount_amount = "Mức giảm tối đa không hợp lệ.";
  }

  const minOrderAmount = optionalMoney(record.min_order_amount);
  if (minOrderAmount === null && record.min_order_amount !== null
    && record.min_order_amount !== undefined && record.min_order_amount !== "") {
    errors.min_order_amount = "Giá trị đơn tối thiểu không hợp lệ.";
  }

  const startsAt = optionalDate(record.starts_at);
  const endsAt = optionalDate(record.ends_at);
  if (startsAt === undefined) errors.starts_at = "Ngày bắt đầu không hợp lệ.";
  if (endsAt === undefined) errors.ends_at = "Ngày kết thúc không hợp lệ.";
  if (typeof startsAt === "string" && typeof endsAt === "string"
    && Date.parse(endsAt) <= Date.parse(startsAt)) {
    errors.ends_at = "Ngày kết thúc phải sau ngày bắt đầu.";
  }

  const totalLimit = positiveInteger(record.usage_limit_total);
  const customerLimit = positiveInteger(record.usage_limit_per_customer);
  if (totalLimit === undefined) errors.usage_limit_total = "Tổng lượt sử dụng phải là số nguyên lớn hơn 0.";
  if (customerLimit === undefined) errors.usage_limit_per_customer = "Giới hạn mỗi khách phải là số nguyên lớn hơn 0.";
  const isActive = typeof record.is_active === "boolean" ? record.is_active : null;
  if (isActive === null) errors.is_active = "Trạng thái không hợp lệ.";

  if (Object.keys(errors).length > 0 || !code || discountValue === null
    || startsAt === undefined || endsAt === undefined
    || totalLimit === undefined || customerLimit === undefined || isActive === null) {
    return { ok: false, errors, message: Object.values(errors)[0] ?? "Dữ liệu mã giảm giá không hợp lệ." };
  }

  return {
    ok: true,
    data: {
      code,
      discount_type: discountType,
      discount_value: discountValue,
      max_discount_amount: maxDiscountAmount,
      min_order_amount: minOrderAmount ?? 0,
      starts_at: startsAt,
      ends_at: endsAt,
      usage_limit_total: totalLimit,
      usage_limit_per_customer: customerLimit,
      is_active: isActive,
    },
  };
}
