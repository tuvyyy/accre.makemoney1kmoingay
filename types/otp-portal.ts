export type PortalAccountOption = {
  id: string;
  email: string;
  label: string | null;
};

export type PortalGrant = {
  id: string;
  customer_id: string;
  account_id: string;
  email: string;
  label: string | null;
  status: string;
  account_status: string;
  assigned_at: string;
  expires_at: string;
  customer_name?: string | null;
  customer_contact?: string | null;
};
export type PortalCustomer = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  approval_status: "PENDING" | "APPROVED" | "REJECTED";
  is_active: boolean;
};
export type PortalEvent = {
  id: string;
  customer_id: string;
  customer_name: string | null;
  customer_email: string | null;
  phone: string | null;
  account_email: string | null;
  device_id: string;
  session_id: string;
  browser: string;
  os: string;
  device_type: string;
  device_label: string | null;
  event_type: "WEB_LOGIN" | "WEB_LOGOUT" | "OTP_REQUEST";
  outcome: string;
  reason: string | null;
  occurred_at: string;
  web_login_at: string;
  last_seen_at: string;
  revoked_at: string | null;
};
