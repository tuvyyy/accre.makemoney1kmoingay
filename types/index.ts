export type ProviderType = "API" | "MANUAL";

export type FulfillmentType = "API" | "MANUAL";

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

export type AdminOrderSummary = {
  attention: number;
  latestCreatedAt: string | null;
  latestUpdatedAt: string | null;
  total: number;
};

export type CustomerApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export type AdminCustomer = {
  id: string;
  name: string | null;
  email: string | null;
  contact: string | null;
  approval_status: CustomerApprovalStatus;
  is_active: boolean;
  approved_at: string | null;
  rejected_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminCustomerSummary = {
  total: number;
  pending: number;
};

export type Provider = {
  id: string;
  name: string;
  code: string;
  type: ProviderType;
  base_url: string | null;
  api_key_env_name: string | null;
  description: string | null;
  is_active: boolean;
  last_synced_at?: string | null;
  last_sync_status?: "NEVER" | "RUNNING" | "SUCCESS" | "FAILED";
  last_sync_message?: string | null;
  last_sync_stats?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type ProviderProduct = {
  id: string;
  provider_id: string | null;
  external_product_id: string | null;
  name: string;
  cost_price: number;
  raw_data: Record<string, unknown> | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  provider?: Provider | null;
};

export type ShopProduct = {
  id: string;
  provider_product_id: string | null;
  slug: string;
  name: string;
  sell_price: number;
  compare_at_price?: number | null;
  description: string | null;
  warranty_policy: string | null;
  support_level: string | null;
  is_featured?: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  provider_product?: ProviderProduct | null;
};

export type Product = ShopProduct & {
  provider_id: string | null;
  external_product_id: string | null;
  category: string | null;
  image_url: string | null;
  cost_price: number;
  cost_price_known?: boolean;
  stock_quantity?: number | null;
  stock_known?: boolean;
  stock_status: string;
  fulfillment_type: FulfillmentType;
  provider?: Provider | null;
  warehouse_color?: string;
  warehouse_label?: string;
};

export type Order = {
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
  sell_price: number;
  cost_price: number;
  profit: number;
  warranty_policy_snapshot: string | null;
  payment_content: string;
  payment_provider: string | null;
  payment_status: string | null;
  payos_order_code: number | null;
  payos_checkout_url: string | null;
  payos_qr_code: string | null;
  payos_payment_link_id: string | null;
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

export type ActivityEventType =
  | "PAGE_VIEW"
  | "PRODUCT_VIEW"
  | "BUY_CLICK"
  | "CHECKOUT_VIEW"
  | "CHECKOUT_STARTED"
  | "ORDER_CREATED"
  | "PAYMENT_VIEW"
  | "PAYMENT_SUCCESS";

export type Visitor = {
  id: string;
  first_seen_at: string;
  last_seen_at: string;
  first_landing_path: string | null;
  first_referrer: string | null;
  created_at: string;
};

export type VisitorSession = {
  id: string;
  visitor_id: string;
  customer_id: string | null;
  started_at: string;
  last_seen_at: string;
  ended_at: string | null;
  ip_hash: string | null;
  user_agent_hash: string | null;
  device_type: "MOBILE" | "TABLET" | "DESKTOP" | "UNKNOWN";
  browser: string;
  os: string;
  landing_path: string | null;
  referrer: string | null;
  is_bot: boolean;
  created_at: string;
};

export type ActivityEvent = {
  id: number;
  visitor_id: string;
  session_id: string;
  customer_id: string | null;
  event_type: ActivityEventType;
  path: string | null;
  shop_product_id: string | null;
  order_id: string | null;
  metadata: Record<string, unknown>;
  occurred_at: string;
};

export type TrackingContext = {
  visitorId: string;
  sessionId: string;
  customerId: string | null;
  ipHash: string | null;
  userAgentHash: string | null;
  deviceType: VisitorSession["device_type"];
  browser: string;
  os: string;
  isBot: boolean;
  requestId: string;
};

export type AnalyticsSummary = {
  uniqueVisitors: number;
  sessions: number;
  pageViews: number;
  productViews: number;
  buyClicks: number;
  checkoutStarts: number;
  ordersCreated: number;
  paymentSuccesses: number;
  visitorToOrderRate: number;
  checkoutToPaidRate: number;
};

export type TrafficTrendPoint = {
  date: string;
  visitors: number;
  sessions: number;
  pageViews: number;
};

export type FunnelStep = {
  key: "VISITOR" | "PRODUCT_VIEW" | "CHECKOUT_STARTED" | "ORDER_CREATED" | "PAYMENT_SUCCESS";
  label: string;
  count: number;
  previousStepRate: number | null;
};

export type TopProductAnalytics = {
  productId: string;
  slug: string;
  name: string;
  views: number;
  buyClicks: number;
  checkouts: number;
  orders: number;
  payments: number;
  conversionRate: number;
};

export type AdminTrackingOverview = {
  summary: AnalyticsSummary;
  trend: TrafficTrendPoint[];
  funnel: FunnelStep[];
  topProducts: TopProductAnalytics[];
  breakdowns: {
    device: Array<{ label: string; count: number }>;
    browser: Array<{ label: string; count: number }>;
    os: Array<{ label: string; count: number }>;
    identity: Array<{ label: string; count: number }>;
  };
  botSessions: number;
};

export type AuditLogRow = {
  id: string;
  event_type: string;
  actor_type: "ADMIN" | "CUSTOMER" | "SYSTEM" | "ANONYMOUS";
  actor_id: string | null;
  actor_label: string | null;
  order_id: string | null;
  order_code: string | null;
  outcome: "SUCCESS" | "FAILURE" | "DENIED" | "DUPLICATE" | "MISMATCH" | "UNKNOWN";
  auth_session_id: string | null;
  visitor_id: string | null;
  visitor_session_id: string | null;
  request_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type AdminActivityEventRow = {
  id: string;
  visitor_id: string;
  session_id: string;
  customer_id: string | null;
  customer_label: string | null;
  event_type: ActivityEventType;
  path: string | null;
  shop_product_id: string | null;
  product_name: string | null;
  product_slug: string | null;
  order_id: string | null;
  order_code: string | null;
  device_type: VisitorSession["device_type"];
  browser: string;
  os: string;
  is_bot: boolean;
  metadata: Record<string, unknown>;
  occurred_at: string;
};

export type AdminVisitorSessionRow = {
  id: string;
  visitor_id: string;
  customer_id: string | null;
  customer_name: string | null;
  customer_email: string | null;
  started_at: string;
  last_seen_at: string;
  ended_at: string | null;
  device_type: VisitorSession["device_type"];
  browser: string;
  os: string;
  landing_path: string | null;
  referrer: string | null;
  is_bot: boolean;
  network_identity_recorded: boolean;
  event_count: number;
  order_count: number;
};

export type PublicOrder = {
  order_code: string;
  customer_name: string;
  customer_contact: string;
  product_name: string;
  sell_price: number;
  status: OrderStatus;
  fulfillment_type: FulfillmentType;
  payment_content: string;
  payment_provider: string | null;
  payment_status: string | null;
  payos_order_code: number | null;
  payos_checkout_url: string | null;
  payos_qr_code: string | null;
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
  created_at: string;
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
