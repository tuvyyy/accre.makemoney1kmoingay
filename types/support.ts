export const SUPPORT_CASE_ISSUE_TYPES = [
  "LOGIN_FAILED",
  "PRODUCT_STOPPED",
  "WRONG_DELIVERY",
  "NOT_RECEIVED",
  "NEED_GUIDANCE",
  "CREDENTIAL_INVALID",
  "OTHER",
] as const;

export const SUPPORT_CASE_STATUSES = [
  "NEW",
  "IN_REVIEW",
  "WAITING_PROVIDER",
  "WAITING_CUSTOMER",
  "RESOLVED",
  "REJECTED",
  "CANCELLED",
] as const;

export const SUPPORT_CASE_RESOLUTION_TYPES = [
  "GUIDANCE",
  "PROVIDER_FIXED",
  "REPLACEMENT_REQUIRED",
  "REPLACED",
  "REFUND_REQUIRED",
  "NO_FAULT_FOUND",
  "OUT_OF_WARRANTY",
  "CUSTOMER_CANCELLED",
  "OTHER",
] as const;

export type SupportCaseIssueType = (typeof SUPPORT_CASE_ISSUE_TYPES)[number];
export type SupportCaseStatus = (typeof SUPPORT_CASE_STATUSES)[number];
export type SupportCaseResolutionType = (typeof SUPPORT_CASE_RESOLUTION_TYPES)[number];
export type SupportCaseRequestKind = "SUPPORT" | "WARRANTY";
export type WarrantyEligibilityStatus =
  | "ELIGIBLE"
  | "EXPIRED"
  | "NO_WARRANTY"
  | "MANUAL_REVIEW"
  | "NOT_DELIVERED"
  | "ORDER_INVALID";
export type SupportCaseVisibility = "CUSTOMER" | "INTERNAL";
export type SupportCaseActorType = "CUSTOMER" | "ADMIN" | "SYSTEM";
export type SupportCaseEventType =
  | "CASE_CREATED"
  | "ELIGIBILITY_EVALUATED"
  | "ADMIN_ACCEPTED"
  | "STATUS_CHANGED"
  | "CUSTOMER_MESSAGE"
  | "ADMIN_MESSAGE"
  | "INTERNAL_NOTE"
  | "PROVIDER_CONTACTED"
  | "PROVIDER_RESPONSE"
  | "RESOLUTION_RECORDED"
  | "CASE_REJECTED"
  | "CASE_CANCELLED"
  | "REPLACEMENT_REQUESTED"
  | "REPLACEMENT_STARTED"
  | "REPLACEMENT_SUCCEEDED"
  | "REPLACEMENT_FAILED_SAFE"
  | "REPLACEMENT_UNKNOWN"
  | "LOCAL_INVENTORY_REPLACEMENT_REQUESTED"
  | "LOCAL_INVENTORY_REPLACEMENT_RESERVED"
  | "LOCAL_INVENTORY_REPLACEMENT_SUCCEEDED"
  | "LOCAL_INVENTORY_REPLACEMENT_FAILED"
  | "LOCAL_INVENTORY_REPLACEMENT_OUT_OF_STOCK";

export type SupportCaseReplacementStatus =
  | "PENDING"
  | "PROCESSING"
  | "SUCCESS"
  | "FAILED_SAFE"
  | "UNKNOWN"
  | "CANCELLED";

export type SupportCaseReplacementSourceType = "API_PROVIDER" | "LOCAL_INVENTORY";
export type InventoryReplacementSelectionStrategy = "AUTO" | "SPECIFIC";

export type SupportCaseReplacement = {
  id: string;
  case_id: string;
  order_id: string;
  replacement_of_fulfillment_record_id: string;
  replacement_source_type: SupportCaseReplacementSourceType;
  inventory_item_id: string | null;
  fulfillment_record_id: string | null;
  selection_strategy: InventoryReplacementSelectionStrategy | null;
  reason: string | null;
  sequence_number: number;
  provider_id: string;
  provider_product_id: string;
  provider_code_snapshot: string;
  provider_name_snapshot: string;
  provider_product_name_snapshot: string;
  external_product_id_snapshot: string | null;
  status: SupportCaseReplacementStatus;
  idempotency_key: string;
  provider_order_id: string | null;
  cost_price_snapshot: number;
  warranty_policy_snapshot: string | null;
  warranty_started_at: string | null;
  warranty_expires_at: string | null;
  delivery_ciphertext?: Buffer | null;
  delivery_iv?: Buffer | null;
  delivery_auth_tag?: Buffer | null;
  delivery_key_version?: number | null;
  attempts: number;
  last_error_code: string | null;
  last_error_safe: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type ReplacementSourceProduct = {
  provider_id: string;
  provider_code: string;
  provider_name: string;
  provider_product_id: string;
  external_product_id: string | null;
  product_name: string;
  cost_price: number;
  stock_quantity: number | null;
  stock_status: string;
};

export type LocalInventoryReplacementOption = {
  id: string;
  display_hint: string;
  created_at: string;
};

export type LocalInventoryReplacementOptions = {
  eligible: boolean;
  shop_product_id: string | null;
  product_name: string;
  current_delivery_hint: string | null;
  available_count: number;
  items: LocalInventoryReplacementOption[];
};

export type SupportCase = {
  id: string;
  case_code: string;
  order_id: string;
  order_code_snapshot: string;
  customer_id: string | null;
  target_fulfillment_record_id: string | null;
  request_kind: SupportCaseRequestKind;
  issue_type: SupportCaseIssueType;
  subject: string | null;
  description: string;
  eligibility_status: WarrantyEligibilityStatus;
  status: SupportCaseStatus;
  resolution_type: SupportCaseResolutionType | null;
  resolution_note: string | null;
  customer_last_message_at: string | null;
  admin_last_action_at: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
};

export type SupportCaseEvent = {
  id: number;
  case_id: string;
  event_type: SupportCaseEventType;
  actor_type: SupportCaseActorType;
  actor_id: string | null;
  visibility: SupportCaseVisibility;
  message: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type WarrantyEligibility = {
  status: WarrantyEligibilityStatus;
  reason: string;
  startedAt: Date | null;
  expiresAt: Date | null;
};

export type PublicSupportCaseEvent = {
  event_type: SupportCaseEventType;
  message: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type PublicSupportCase = {
  case_code: string;
  order_code: string;
  product_name: string;
  request_kind: SupportCaseRequestKind;
  issue_type: SupportCaseIssueType;
  subject: string | null;
  description: string;
  eligibility: {
    status: WarrantyEligibilityStatus;
    reason: string | null;
    started_at: string | null;
    expires_at: string | null;
  };
  status: SupportCaseStatus;
  resolution: {
    type: SupportCaseResolutionType;
    note: string;
    resolved_at: string | null;
  } | null;
  timeline: PublicSupportCaseEvent[];
  created_at: string;
  updated_at: string;
};

export type AdminSupportCaseListItem = SupportCase & {
  product_name: string;
  customer_name: string | null;
  customer_contact: string | null;
  provider_name_snapshot: string | null;
  provider_order_id: string | null;
  total_count: number;
};

export type AdminSupportCaseDetail = {
  case: SupportCase;
  order: {
    id: string;
    order_code: string;
    customer_name: string;
    customer_contact: string;
    product_name: string;
    sell_price: number;
    status: string;
    delivered_at: string | null;
    warranty_started_at: string | null;
    warranty_expires_at: string | null;
    warranty_terms_snapshot?: import("@/lib/warranty").WarrantyTerms | null;
    warranty_policy_snapshot: string | null;
    fulfillment_type: string;
    shop_product_id: string | null;
  };
  source: {
    fulfillment_record_id: string | null;
    record_type: "ORIGINAL" | "REPLACEMENT" | null;
    provider_name: string | null;
    provider_code: string | null;
    provider_archived: boolean;
    provider_product_name: string | null;
    external_product_id: string | null;
    provider_order_id: string | null;
    cost_price: number | null;
    delivered_at: string | null;
    support_contact: {
      id: string;
      label: string;
      channel: string;
      value: string | null;
      url: string | null;
      note: string | null;
    } | null;
  };
  fulfillment_history: Array<{
    id: string;
    record_type: "ORIGINAL" | "REPLACEMENT";
    replacement_of_id: string | null;
    provider_name: string | null;
    provider_product_name: string | null;
    provider_order_id: string | null;
    external_product_id: string | null;
    cost_price: number;
    warranty_policy: string | null;
    delivered_at: string;
    inventory_display_hint: string | null;
    replacement_reason: string | null;
  }>;
  replacements: Array<Omit<SupportCaseReplacement,
    "delivery_ciphertext" | "delivery_iv" | "delivery_auth_tag" | "delivery_key_version">>;
  events: SupportCaseEvent[];
};
