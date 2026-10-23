export type ChatGptPlan = "PLUS" | "PRO" | "FREE";
export type MonitorError = "VERIFICATION_REQUIRED" | "LOGIN_FAILED" | "LOGIN_PAGE_UNAVAILABLE" | "UNRECOGNIZED_PLAN" | "ACCOUNT_MISMATCH" | "TIMEOUT" | "CHECK_FAILED" | "KEY_UNAVAILABLE" | "BROWSER_UNAVAILABLE";
export type LoginDiagnostics = {
  stage: "START" | "OPEN_LOGIN" | "EMAIL" | "PASSWORD" | "TOTP" | "SIGNED_IN" | "SETTINGS";
  reason: "IN_PROGRESS" | "UNSUPPORTED_ORIGIN" | "VERIFICATION_REQUIRED" | "REJECTED" | "FORM_NOT_COMPLETED" | "PLAN_NOT_RECOGNIZED" | "EXCEPTION" | "HTTP_REJECTED";
  initialHttpStatus?: number;
  emailEntered: boolean;
  passwordEntered: boolean;
  totpEntered: boolean;
  emailVisible: boolean;
  passwordVisible: boolean;
  otpVisible: boolean;
  loginVisible: boolean;
};
export type PlanObservation = {
  plan: ChatGptPlan;
  periodEnd: string | null;
  periodKind: "RENEWAL" | "EXPIRY" | null;
};
export type CheckResult = { ok: true; observation: PlanObservation; storageState: unknown }
  | { ok: false; error: MonitorError; diagnostics?: LoginDiagnostics };
export type MonitorSummary = {
  account_id: string;
  enabled: boolean;
  status: "UNKNOWN" | ChatGptPlan | "AUTH_REQUIRED" | "ERROR";
  last_known_plan: ChatGptPlan | null;
  period_end: string | null;
  period_kind: "RENEWAL" | "EXPIRY" | null;
  last_checked_at: string | null;
  attempted_at: string | null;
  next_check_at: string;
  lost_plus_at: string | null;
  error_code: MonitorError | null;
  checking: boolean;
  days_until_period_end: number | null;
};
