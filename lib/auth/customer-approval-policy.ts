// An explicit false temporarily removes manual approval after email verification.
// Account suspension/rejection and OTP account grants remain enforced separately.
export function customerApprovalRequired() {
  return process.env.CUSTOMER_APPROVAL_REQUIRED !== "false";
}
