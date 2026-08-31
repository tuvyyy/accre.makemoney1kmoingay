import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const migration = read("supabase/migrations/054_fulfillment_reconciliation.sql");
const worker = read("lib/services/fulfillment-job-service.ts");
const reconciliation = read("lib/services/fulfillment-reconciliation-service.ts");
const route = read("app/api/admin/orders/[code]/reconcile-fulfillment/route.ts");
const orderUpdateRoute = read("app/api/admin/orders/[code]/route.ts");
const actions = read("components/admin/AdminFulfillmentActions.tsx");

describe("ambiguous provider fulfillment reconciliation", () => {
  it("persists an explicit pending reconciliation instead of auto retrying UNKNOWN jobs", () => {
    expect(migration).toContain("reconciliation_status text not null default 'NOT_REQUIRED'");
    expect(migration).toContain("where status = 'UNKNOWN'");
    expect(migration).toContain("'CONFIRMED_NOT_CREATED'");
    expect(migration).toContain("'CONFIRMED_DELIVERED'");
    expect(worker).toContain("reconciliation_status = 'PENDING'");
    expect(worker).toContain("next_attempt_at = null");
    const automaticQueue = worker.slice(
      worker.indexOf("async function claimNextJob"),
      worker.indexOf("export async function recoverStaleFulfillmentLocks"),
    );
    expect(automaticQueue).toContain("'PENDING'");
    expect(automaticQueue).toContain("'FAILED_SAFE'");
    expect(automaticQueue).not.toContain("'UNKNOWN'");
  });

  it("moves stale worker locks to admin reconciliation and records the order event", () => {
    const recovery = worker.slice(
      worker.indexOf("export async function recoverStaleFulfillmentLocks"),
      worker.indexOf("async function loadPaidOrder"),
    );
    expect(recovery).toContain("status = 'UNKNOWN'");
    expect(recovery).toContain("status = 'LOI_API'");
    expect(recovery).toContain("FULFILLMENT_RECONCILIATION_REQUIRED");
    const orderLock = recovery.indexOf("select * from private.orders");
    const jobLock = recovery.indexOf("select * from private.fulfillment_jobs", orderLock);
    expect(orderLock).toBeGreaterThan(-1);
    expect(orderLock).toBeLessThan(jobLock);
  });

  it("marks the order as actively calling the provider before sending the request", () => {
    const start = worker.indexOf("status = 'DANG_GOI_API'");
    const call = worker.indexOf("adapter.fulfillOrder");
    expect(start).toBeGreaterThan(-1);
    expect(start).toBeLessThan(call);
    expect(worker).toContain("ORDER_CHANGED_BEFORE_PROVIDER_CALL");
  });

  it("keeps provider evidence when a response arrives but the delivery commit fails", () => {
    expect(worker).toContain("unknownContext.providerOrderId = result.providerOrderId");
    expect(worker).toContain("unknownContext.responseReceived = true");
    expect(worker).toContain("provider_order_id = coalesce(${context.providerOrderId ?? null}, provider_order_id)");
    expect(worker).toContain("providerResponseReceived");
  });

  it("creates a fresh job only after admin confirms the provider created nothing", () => {
    const notCreated = reconciliation.slice(
      reconciliation.indexOf('input.outcome === "CONFIRMED_NOT_CREATED"'),
      reconciliation.indexOf("const deliveryContent"),
    );
    expect(notCreated).toContain("status = 'CANCELLED'");
    expect(notCreated).toContain("insert into private.fulfillment_jobs");
    expect(notCreated).toContain("randomUUID()");
    expect(notCreated).toContain("reconciledFromJobId");
  });

  it("records a confirmed provider delivery without another provider call", () => {
    expect(reconciliation).toContain("PROVIDER_RECONCILED_DELIVERY");
    expect(reconciliation).toContain("createOriginalFulfillmentRecord");
    expect(reconciliation).toContain("FULFILLMENT_RECONCILED_DELIVERED");
    expect(reconciliation).not.toContain("fulfillOrder(");
  });

  it("requires recent admin re-authentication and exposes only the two safe decisions", () => {
    expect(route).toContain('requireAdminApi(request, { permission: "fulfillment.write", mutation: true, reauth: true })');
    expect(route).toContain("reason.length < 5");
    expect(actions).toContain("Nguồn xác nhận chưa tạo đơn");
    expect(actions).toContain("Nguồn xác nhận đã giao");
    expect(actions).toContain("REAUTH_REQUIRED");
  });

  it("blocks generic status changes from silently dismissing an ambiguous provider result", () => {
    expect(orderUpdateRoute).toContain("const statusChangeBlock = getManualDeliveryJobsBlock(lockedJobs)");
    const cancellation = orderUpdateRoute.slice(
      orderUpdateRoute.indexOf("CANCEL_PENDING_JOB_STATUSES.has(nextStatus)"),
      orderUpdateRoute.indexOf("const financialChange"),
    );
    expect(cancellation).toContain("'PENDING', 'FAILED_SAFE'");
    expect(cancellation).not.toContain("'UNKNOWN'");
  });
});
