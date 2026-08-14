export type VoucherDiscountType = "FIXED" | "PERCENT";

export type VoucherRedemptionStatus = "RESERVED" | "REDEEMED" | "RELEASED";

export type VoucherErrorCode =
  | "NOT_FOUND"
  | "DISABLED"
  | "NOT_STARTED"
  | "EXPIRED"
  | "MIN_ORDER_NOT_MET"
  | "TOTAL_LIMIT_REACHED"
  | "CUSTOMER_LIMIT_REACHED"
  | "CUSTOMER_IDENTITY_REQUIRED"
  | "INVALID_CONFIGURATION";

export type VoucherTransitionErrorCode =
  | "RESERVATION_NOT_FOUND"
  | "RESERVATION_RELEASED"
  | "RESERVATION_REDEEMED"
  | "ORDER_CONFLICT";

export type Voucher = {
  id: string;
  code: string;
  code_normalized: string;
  discount_type: VoucherDiscountType;
  discount_value: number;
  max_discount_amount: number | null;
  min_order_amount: number;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit_total: number | null;
  usage_limit_per_customer: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type VoucherRedemption = {
  id: string;
  voucher_id: string;
  order_id: string | null;
  customer_id: string | null;
  identity_hash: string | null;
  status: VoucherRedemptionStatus;
  discount_amount: number;
  reserved_at: string;
  redeemed_at: string | null;
  released_at: string | null;
  created_at: string;
  updated_at: string;
};

export type VoucherPricingResult = {
  subtotal: number;
  discountAmount: number;
  finalAmount: number;
};

export type VoucherUsageSnapshot = {
  totalUsage: number;
  customerUsage: number;
};

export type VoucherValidationResult = VoucherPricingResult & {
  valid: boolean;
  voucher: Voucher | null;
  errorCode: VoucherErrorCode | null;
};

export type VoucherReservationResult = VoucherValidationResult & {
  reservation: VoucherRedemption | null;
};

export type VoucherTransitionResult = {
  ok: boolean;
  reservation: VoucherRedemption | null;
  errorCode: VoucherTransitionErrorCode | null;
};

export type AdminVoucherStatus =
  | "RUNNING"
  | "UPCOMING"
  | "EXPIRED"
  | "DISABLED"
  | "EXHAUSTED";

export type AdminVoucherRow = Voucher & {
  redeemed_count: number;
  reserved_count: number;
  status: AdminVoucherStatus;
};

export type AdminVoucherPage = {
  items: AdminVoucherRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type AdminVoucherInput = {
  code: string;
  discount_type: VoucherDiscountType;
  discount_value: number;
  max_discount_amount: number | null;
  min_order_amount: number;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit_total: number | null;
  usage_limit_per_customer: number | null;
  is_active: boolean;
};
