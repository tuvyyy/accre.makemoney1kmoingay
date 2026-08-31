import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getManualDeliveryBlock, getManualDeliveryJobsBlock } from "@/lib/manual-delivery-safety";

const read = (path: string) => readFileSync(path, "utf8");
const manualDeliveryRoute = read("app/api/admin/orders/[code]/delivery/route.ts");
const orderUpdateRoute = read("app/api/admin/orders/[code]/route.ts");
const fulfillmentActions = read("components/admin/AdminFulfillmentActions.tsx");
const orderEditor = read("components/admin/AdminOrderEditor.tsx");
const fulfillmentWorker = read("lib/services/fulfillment-job-service.ts");

function functionSource(name: string, nextName: string) {
  return fulfillmentWorker.slice(
    fulfillmentWorker.indexOf(`async function ${name}`),
    fulfillmentWorker.indexOf(`async function ${nextName}`),
  );
}

describe("manual delivery race protection", () => {
  it("blocks active and ambiguous fulfillment outcomes", () => {
    expect(getManualDeliveryBlock("PROCESSING")?.code).toBe("FULFILLMENT_IN_PROGRESS");
    expect(getManualDeliveryBlock("UNKNOWN")?.code).toBe("FULFILLMENT_RECONCILIATION_REQUIRED");
    expect(getManualDeliveryBlock("SUCCESS")?.code).toBe("FULFILLMENT_RECONCILIATION_REQUIRED");
    expect(getManualDeliveryBlock("PENDING")).toBeNull();
    expect(getManualDeliveryBlock("FAILED_SAFE")).toBeNull();
  });

  it("prioritizes an in-progress job when an order has multiple jobs", () => {
    expect(getManualDeliveryJobsBlock([
      { status: "UNKNOWN" },
      { status: "PROCESSING" },
    ])?.code).toBe("FULFILLMENT_IN_PROGRESS");
  });

  it("locks fulfillment jobs before writing manual delivery", () => {
    const lockPosition = manualDeliveryRoute.indexOf("select id, status from private.fulfillment_jobs");
    const deliveryPosition = manualDeliveryRoute.indexOf("update private.orders set status = 'DA_GIAO_HANG'");
    expect(lockPosition).toBeGreaterThan(-1);
    expect(manualDeliveryRoute.slice(lockPosition, deliveryPosition)).toContain("for update");
    expect(lockPosition).toBeLessThan(deliveryPosition);
    expect(manualDeliveryRoute).toContain("getManualDeliveryJobsBlock(jobs)");
  });

  it("never cancels a processing or unknown job as part of manual delivery", () => {
    const cancelPosition = manualDeliveryRoute.indexOf("update private.fulfillment_jobs set status = 'CANCELLED'");
    const cancelEnd = manualDeliveryRoute.indexOf("`;", cancelPosition);
    const cancellationQuery = manualDeliveryRoute.slice(cancelPosition, cancelEnd);
    expect(cancellationQuery).toContain("'PENDING', 'FAILED_SAFE'");
    expect(cancellationQuery).not.toContain("'PROCESSING'");
    expect(cancellationQuery).not.toContain("'UNKNOWN'");
  });

  it("uses order-then-job locking in worker completion transactions", () => {
    const completionFunctions = [
      functionSource("finishSafeFailure", "finishLocalInventoryFailure"),
      functionSource("finishLocalInventoryFailure", "deferForAdmin"),
      functionSource("deferForAdmin", "finishUnknown"),
      functionSource("finishUnknown", "continuePendingProviderSession"),
    ];

    for (const source of completionFunctions) {
      expect(source.indexOf("update private.orders")).toBeGreaterThan(-1);
      expect(source.indexOf("update private.orders")).toBeLessThan(source.indexOf("update private.fulfillment_jobs"));
    }
  });

  it("applies the same guard to the generic order editor API and admin UI", () => {
    expect(orderUpdateRoute).toContain("getManualDeliveryJobsBlock(lockedJobs)");
    expect(orderUpdateRoute).toContain('nextStatus === "DA_GIAO_HANG"');
    expect(fulfillmentActions).toContain("getManualDeliveryBlock(activeFulfillmentStatus)");
    expect(orderEditor).toContain("option.value === order.status");
  });
});
