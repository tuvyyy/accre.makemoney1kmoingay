import type {
  SupportCaseIssueType,
  SupportCaseRequestKind,
  SupportCaseStatus,
} from "@/types";

const WARRANTY_ISSUES = new Set<SupportCaseIssueType>([
  "LOGIN_FAILED",
  "PRODUCT_STOPPED",
  "WRONG_DELIVERY",
  "CREDENTIAL_INVALID",
]);

const ALLOWED_TRANSITIONS: Record<SupportCaseStatus, readonly SupportCaseStatus[]> = {
  NEW: ["IN_REVIEW", "CANCELLED"],
  IN_REVIEW: ["WAITING_PROVIDER", "WAITING_CUSTOMER", "RESOLVED", "REJECTED"],
  WAITING_PROVIDER: ["IN_REVIEW", "WAITING_CUSTOMER", "RESOLVED", "REJECTED"],
  WAITING_CUSTOMER: ["IN_REVIEW", "WAITING_PROVIDER", "RESOLVED", "REJECTED"],
  RESOLVED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function determineSupportRequestKind(issueType: SupportCaseIssueType): SupportCaseRequestKind {
  return isProviderQualityIssue(issueType) ? "WARRANTY" : "SUPPORT";
}

export function isProviderQualityIssue(issueType: SupportCaseIssueType) {
  return WARRANTY_ISSUES.has(issueType);
}

export function canTransitionSupportCase(from: SupportCaseStatus, to: SupportCaseStatus) {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertSupportCaseTransition(from: SupportCaseStatus, to: SupportCaseStatus) {
  if (!canTransitionSupportCase(from, to)) {
    throw new Error(`INVALID_CASE_TRANSITION:${from}:${to}`);
  }
}

export function isTerminalSupportCase(status: SupportCaseStatus) {
  return ALLOWED_TRANSITIONS[status].length === 0;
}
