import { sanitizeMetadata } from "@/lib/tracking/privacy";
import type { PublicSupportCase, SupportCase, SupportCaseEvent } from "@/types";

export function mapPublicSupportCase(
  supportCase: SupportCase,
  productName: string,
  events: SupportCaseEvent[],
): PublicSupportCase {
  const customerEvents = events.filter((event) => event.visibility === "CUSTOMER");
  const eligibilityEvent = [...customerEvents].reverse()
    .find((event) => event.event_type === "ELIGIBILITY_EVALUATED");
  const metadata = eligibilityEvent?.metadata ?? {};
  return {
    case_code: supportCase.case_code,
    order_code: supportCase.order_code_snapshot,
    product_name: productName,
    request_kind: supportCase.request_kind,
    issue_type: supportCase.issue_type,
    subject: supportCase.subject,
    description: supportCase.description,
    eligibility: {
      status: supportCase.eligibility_status,
      reason: typeof metadata.reason === "string" ? metadata.reason : null,
      started_at: typeof metadata.startedAt === "string" ? metadata.startedAt : null,
      expires_at: typeof metadata.expiresAt === "string" ? metadata.expiresAt : null,
    },
    status: supportCase.status,
    resolution: supportCase.resolution_type && supportCase.resolution_note ? {
      type: supportCase.resolution_type,
      note: supportCase.resolution_note,
      resolved_at: supportCase.resolved_at,
    } : null,
    timeline: customerEvents.map((event) => ({
      event_type: event.event_type,
      message: event.message,
      metadata: sanitizeMetadata(event.metadata, new Set([
        "status", "reason", "startedAt", "expiresAt", "from", "to", "resolutionType",
      ])),
      created_at: event.created_at,
    })),
    created_at: supportCase.created_at,
    updated_at: supportCase.updated_at,
  };
}
