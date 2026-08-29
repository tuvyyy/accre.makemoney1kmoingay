import type { FulfillmentJobStatus } from "@/types";

export type ManualDeliveryBlockCode =
  | "FULFILLMENT_IN_PROGRESS"
  | "FULFILLMENT_RECONCILIATION_REQUIRED";

export type ManualDeliveryBlock = {
  code: ManualDeliveryBlockCode;
  message: string;
};

export function getManualDeliveryBlock(
  status: FulfillmentJobStatus | null | undefined,
): ManualDeliveryBlock | null {
  if (status === "PROCESSING") {
    return {
      code: "FULFILLMENT_IN_PROGRESS",
      message: "Nguồn đang xử lý đơn. Chưa thể giao thủ công để tránh giao trùng.",
    };
  }

  if (status === "UNKNOWN") {
    return {
      code: "FULFILLMENT_RECONCILIATION_REQUIRED",
      message: "Kết quả từ nguồn chưa rõ. Hãy đối soát nguồn trước khi giao thủ công.",
    };
  }

  if (status === "SUCCESS") {
    return {
      code: "FULFILLMENT_RECONCILIATION_REQUIRED",
      message: "Nguồn đã báo giao thành công nhưng đơn chưa hoàn tất. Hãy đối soát trước khi giao thêm.",
    };
  }

  return null;
}

export function getManualDeliveryJobsBlock(
  jobs: Array<{ status: FulfillmentJobStatus }>,
): ManualDeliveryBlock | null {
  for (const status of ["PROCESSING", "UNKNOWN", "SUCCESS"] as const) {
    if (jobs.some((job) => job.status === status)) return getManualDeliveryBlock(status);
  }
  return null;
}
