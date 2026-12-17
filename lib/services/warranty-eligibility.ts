import { displayWarrantyPolicy, getWarrantyDefinition } from "@/lib/warranty";
import type { Order, OrderFulfillmentRecord, WarrantyEligibility } from "@/types";

type EligibilityOrder = Pick<
  Order,
  "status" | "delivered_at" | "warranty_started_at" | "warranty_expires_at" | "warranty_policy_snapshot"
>;
type EligibilityFulfillment = Pick<
  OrderFulfillmentRecord,
  "delivered_at" | "warranty_policy_snapshot"
>;

function validDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function evaluateWarrantyEligibility(input: {
  order: EligibilityOrder;
  fulfillmentRecord: EligibilityFulfillment | null;
  currentTime?: Date;
}): WarrantyEligibility {
  const { order, fulfillmentRecord } = input;
  const now = input.currentTime ?? new Date();

  if (order.status === "DA_HUY" || order.status === "DA_HOAN_TIEN") {
    return { status: "ORDER_INVALID", reason: "ORDER_FINALIZED", startedAt: null, expiresAt: null };
  }

  const deliveredAt = validDate(fulfillmentRecord?.delivered_at ?? order.delivered_at);
  if (!deliveredAt || !fulfillmentRecord) {
    return { status: "NOT_DELIVERED", reason: "NO_VERIFIED_FULFILLMENT", startedAt: null, expiresAt: null };
  }

  const policy = fulfillmentRecord.warranty_policy_snapshot ?? order.warranty_policy_snapshot;
  const definition = getWarrantyDefinition(policy);
  const startedAt = validDate(order.warranty_started_at) ?? deliveredAt;

  if (!policy || !policy.trim()) {
    return { status: "MANUAL_REVIEW", reason: "MISSING_WARRANTY_SNAPSHOT", startedAt, expiresAt: null };
  }
  const recognizedPolicy = displayWarrantyPolicy(policy);
  if (!recognizedPolicy) {
    return { status: "MANUAL_REVIEW", reason: "UNKNOWN_WARRANTY_SNAPSHOT", startedAt, expiresAt: null };
  }
  if (definition.kind === "NONE") {
    return { status: "NO_WARRANTY", reason: "NO_WARRANTY_POLICY", startedAt, expiresAt: startedAt };
  }
  if (definition.kind === "LOGIN") {
    return { status: "MANUAL_REVIEW", reason: "LOGIN_WARRANTY_REQUIRES_REVIEW", startedAt, expiresAt: null };
  }
  if (definition.kind === "FULL" && !validDate(order.warranty_expires_at)) {
    return { status: "ELIGIBLE", reason: "FULL_WARRANTY", startedAt, expiresAt: null };
  }

  const expiresAt = validDate(order.warranty_expires_at)
    ?? new Date(startedAt.getTime() + (definition.kind === "DURATION" ? definition.durationMinutes : 0) * 60_000);
  return now.getTime() <= expiresAt.getTime()
    ? { status: "ELIGIBLE", reason: "WITHIN_WARRANTY_WINDOW", startedAt, expiresAt }
    : { status: "EXPIRED", reason: "WARRANTY_WINDOW_EXPIRED", startedAt, expiresAt };
}
