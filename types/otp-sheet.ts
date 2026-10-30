export type OtpSheetAccount = {
  id: string; email: string; status: "ACTIVE" | "DISABLED" | "DEAD"; account_type: string; recorded_on: string;
  purchased_on: string | null; password_configured: boolean; totp_configured: boolean;
};
export type OtpSheetCustomer = {
  id: string; name: string | null; phone: string | null; email: string | null;
  approval_status: string; is_active: boolean;
};
export type OtpSheetGrant = {
  id: string; account_id: string; customer_id: string; assigned_at: string;
  expires_at: string; status: string;
};
export type OtpSheetData = {
  accounts: OtpSheetAccount[]; customers: OtpSheetCustomer[]; grants: OtpSheetGrant[]; now: number;
};
