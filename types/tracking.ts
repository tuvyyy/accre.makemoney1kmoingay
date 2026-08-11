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

export type TrafficTrendPoint = { date: string; visitors: number; sessions: number; pageViews: number };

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
