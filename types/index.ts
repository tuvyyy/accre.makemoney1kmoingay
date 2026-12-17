import type { FulfillmentType } from "./products";

export type { AdminCustomerSummary, AdminOrderSummary } from "./admin";
export type {
  InventoryImportError, InventoryImportResult, InventoryItemStatus,
  ProductInventoryItem, ProductInventoryItemDetail, ProductInventoryReveal,
  ProductInventoryStats,
} from "./inventory";
export type { Provider, ProviderProduct, ProviderSupportChannel, ProviderSupportContact, ProviderType } from "./providers";
export type {
  AdminProductListCounts, AdminProductListQuery, AdminProductListResult,
  AdminProductListStatus, AdminProductView, CheckoutInputMode, FulfillmentType, Product, ShopProduct,
} from "./products";
export type {
  ActivityEvent, ActivityEventType, AdminActivityEventRow, AdminTrackingOverview,
  AdminVisitorSessionRow, AnalyticsSummary, AuditLogRow, FunnelStep, TopProductAnalytics,
  TrackingContext, TrafficTrendPoint, Visitor, VisitorSession,
} from "./tracking";
export type {
  AdminSupportCaseDetail, AdminSupportCaseListItem, PublicSupportCase,
  PublicSupportCaseEvent, SupportCase, SupportCaseActorType, SupportCaseEvent,
  SupportCaseEventType, SupportCaseIssueType, SupportCaseRequestKind,
  SupportCaseResolutionType, SupportCaseStatus, SupportCaseVisibility,
  SupportCaseReplacement, SupportCaseReplacementStatus, SupportCaseReplacementSourceType,
  InventoryReplacementSelectionStrategy, LocalInventoryReplacementOption,
  LocalInventoryReplacementOptions, ReplacementSourceProduct,
  WarrantyEligibility, WarrantyEligibilityStatus,
} from "./support";
export {
  SUPPORT_CASE_ISSUE_TYPES, SUPPORT_CASE_RESOLUTION_TYPES, SUPPORT_CASE_STATUSES,
} from "./support";
export type {
  ProviderProductQualityRow, ProviderQualityLabel, ProviderQualityRow,
  ShopProductQualityRow, ShopProductSourceComparison, WaitingProviderCase,
  WarrantyAnalyticsFilterOption, WarrantyAnalyticsFilters, WarrantyAnalyticsOverview,
  WarrantyAnalyticsPeriod, WarrantyDataQuality, WarrantyIssueBreakdown,
  WarrantyResolutionBreakdown, WarrantyTrendPoint,
} from "./support-analytics";
export type {
  AdminVoucherInput, AdminVoucherPage, AdminVoucherRow, AdminVoucherStatus,
  Voucher, VoucherDiscountType, VoucherErrorCode, VoucherPricingResult,
  VoucherRedemption, VoucherRedemptionStatus, VoucherReservationResult,
  VoucherTransitionErrorCode, VoucherTransitionResult, VoucherUsageSnapshot,
  VoucherValidationResult,
} from "./vouchers";

export type OrderStatus =
  | "CHO_THANH_TOAN"
  | "DA_THANH_TOAN"
  | "DANG_XU_LY"
  | "DANG_GOI_API"
  | "DA_GIAO_HANG"
  | "LOI_API"
  | "CHO_XU_LY_THU_CONG"
  | "DA_HUY"
  | "DA_HOAN_TIEN";

export type CustomerApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export type AdminCustomerOtpGrantSummary = {
  id: string;
  email: string;
  label: string | null;
  status: string;
  account_status: string;
  assigned_at: string;
  expires_at: string;
};

export type AdminCustomer = {
  id: string;
  name: string | null;
  email: string | null;
  contact: string | null;
  phone?: string | null;
  approval_status: CustomerApprovalStatus;
  is_active: boolean;
  approved_at: string | null;
  rejected_at: string | null;
  created_at: string;
  updated_at: string;
  otp_grants?: AdminCustomerOtpGrantSummary[];
};

export type Order = {
  quantity?: number;
  id: string;
  order_code: string;
  customer_id: string | null;
  visitor_id: string | null;
  visitor_session_id: string | null;
  customer_name: string;
  customer_contact: string;
  customer_note: string | null;
  product_id: string | null;
  shop_product_id: string | null;
  provider_product_id: string | null;
  provider_id: string | null;
  external_product_id: string | null;
  product_name: string;
  product_description?: string | null;
  list_price_snapshot: number;
  discount_amount: number;
  voucher_id: string | null;
  voucher_code_snapshot: string | null;
  sell_price: number;
  cost_price: number;
  profit: number;
  warranty_policy_snapshot: string | null;
  warranty_terms_snapshot?: import("@/lib/warranty").WarrantyTerms | null;
  delivered_at: string | null;
  warranty_started_at: string | null;
  warranty_expires_at: string | null;
  payment_content: string;
  payment_provider: string | null;
  payment_status: string | null;
  payos_order_code: number | null;
  payos_checkout_url: string | null;
  payos_qr_code: string | null;
  payos_payment_link_id: string | null;
  payos_bank_code?: string | null;
  payos_account_number?: string | null;
  payos_account_name?: string | null;
  payos_description?: string | null;
  payment_expires_at?: string | null;
  payment_review_required?: boolean;
  payment_review_reason?: PaymentReviewReason | null;
  paid_amount: number | null;
  paid_at: string | null;
  payment_raw: Record<string, unknown> | null;
  status: OrderStatus;
  fulfillment_type: FulfillmentType;
  delivery_data: Record<string, unknown> | null;
  delivery_ciphertext?: Buffer | null;
  delivery_iv?: Buffer | null;
  delivery_auth_tag?: Buffer | null;
  delivery_key_version?: number | null;
  api_result: Record<string, unknown> | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentReviewReason =
  | "UNMATCHED_ORDER"
  | "LATE_AFTER_CANCELLATION"
  | "AMOUNT_MISMATCH"
  | "MULTIPLE_PAYMENT";

export type OrderFulfillmentRecordType = "ORIGINAL" | "REPLACEMENT";

export type OrderFulfillmentRecord = {
  id: string;
  order_id: string;
  order_code: string;
  record_type: OrderFulfillmentRecordType;
  replacement_of_id: string | null;
  shop_product_id_snapshot: string | null;
  shop_product_name_snapshot: string;
  provider_id: string | null;
  provider_code_snapshot: string | null;
  provider_name_snapshot: string | null;
  provider_product_id: string | null;
  external_product_id_snapshot: string | null;
  provider_product_name_snapshot: string | null;
  provider_order_id: string | null;
  cost_price_snapshot: number;
  sell_price_snapshot: number;
  warranty_policy_snapshot: string | null;
  warranty_terms_snapshot?: import("@/lib/warranty").WarrantyTerms | null;
  delivered_at: string;
  delivery_ciphertext?: Buffer | null;
  delivery_iv?: Buffer | null;
  delivery_auth_tag?: Buffer | null;
  delivery_key_version?: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type PublicOrder = {
  quantity?: number;
  order_code: string;
  customer_name: string;
  customer_contact: string;
  customer_note?: string | null;
  product_name: string;
  product_description?: string | null;
  list_price: number;
  discount_amount: number;
  voucher_code: string | null;
  final_amount: number;
  sell_price: number;
  status: OrderStatus;
  payment_content: string;
  payment_provider: string | null;
  payment_status: string | null;
  payos_order_code: number | null;
  payos_checkout_url: string | null;
  payos_qr_code: string | null;
  payment_expires_at?: string | null;
  payment_review_required?: boolean;
  payment_review_reason?: PaymentReviewReason | null;
  paid_amount: number | null;
  paid_at: string | null;
  delivery_data: Record<string, unknown> | null;
  fulfillment_progress: {
    type: "VIOTP_WAITING";
    phone_number: string;
    country_iso: "VN";
    service_name: string;
    message: string;
  } | null;
  delivered_at: string | null;
  warranty_policy_snapshot: string | null;
  warranty_terms_snapshot?: import("@/lib/warranty").WarrantyTerms | null;
  warranty_started_at: string | null;
  warranty_expires_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ApiLog = {
  id: string;
  provider_id: string | null;
  order_id: string | null;
  action: string;
  request_data: Record<string, unknown> | null;
  response_data: Record<string, unknown> | null;
  status: string;
  error_message: string | null;
  created_at: string;
};

export type PaymentEvent = {
  id: string;
  provider_code: string;
  transaction_id: string | null;
  order_code: string | null;
  payos_order_code: number | null;
  amount: number;
  description: string | null;
  raw_payload: Record<string, unknown> | null;
  matched_order_id: string | null;
  status: string;
  error_message: string | null;
  review_status: "NOT_REQUIRED" | "PENDING" | "RESOLVED";
  review_reason: PaymentReviewReason | null;
  review_resolution: "REFUNDED" | null;
  review_note: string | null;
  refund_reference: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
};

export type OrderRefundRecord = {
  id: string;
  order_id: string;
  order_code_snapshot: string;
  refund_kind: "FULL";
  amount: number;
  currency: "VND";
  payment_provider_snapshot: string;
  external_reference: string;
  reason: string;
  recorded_by: string | null;
  recorded_at: string;
};

export type OrderEvent = {
  id: string;
  order_id: string | null;
  order_code: string;
  action: string;
  old_status: OrderStatus | null;
  new_status: OrderStatus | null;
  note: string | null;
  actor: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type FulfillmentJobStatus =
  | "PENDING"
  | "PROCESSING"
  | "SUCCESS"
  | "FAILED_SAFE"
  | "UNKNOWN"
  | "CANCELLED";

export type FulfillmentReconciliationStatus =
  | "NOT_REQUIRED"
  | "PENDING"
  | "CONFIRMED_NOT_CREATED"
  | "CONFIRMED_DELIVERED";

export type FulfillmentJob = {
  id: string;
  order_id: string | null;
  order_code: string;
  provider_code: string | null;
  status: FulfillmentJobStatus;
  attempts: number;
  max_attempts: number;
  idempotency_key: string;
  locked_at: string | null;
  locked_by: string | null;
  last_error?: string | null;
  provider_order_id: string | null;
  request_started_at: string | null;
  response_received_at: string | null;
  last_error_code: string | null;
  last_error_safe: string | null;
  metadata: Record<string, unknown> | null;
  reconciliation_status: FulfillmentReconciliationStatus;
  reconciliation_required_at: string | null;
  reconciled_at: string | null;
  reconciled_by: string | null;
  reconciliation_note: string | null;
  next_attempt_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type Setting = {
  key: string;
  value: unknown;
  description: string | null;
  updated_at: string;
};

export type AppSettings = {
  maintenance_mode: boolean;
  maintenance_message: string;
  allow_new_orders: boolean;
  allow_order_lookup: boolean;
};

export type PaymentSettings = {
  payment_bank_name: string;
  payment_bank_code: string;
  payment_account_number: string;
  payment_account_name: string;
  payment_qr_note: string;
  support_zalo_name: string;
  support_zalo_phone: string;
  support_zalo_url: string;
  support_zalo_qr_image: string;
};
