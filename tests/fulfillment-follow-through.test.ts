import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ process: vi.fn() }));
vi.mock("@/lib/services/fulfillment-job-service", () => ({ processFulfillmentJob: mocks.process }));

import { processFulfillmentJobUntilSettled } from "@/lib/services/fulfillment-follow-through";

const pending = { ok: true, status: "PENDING_PROVIDER", message: "waiting" };
const delivered = { ok: true, status: "SUCCESS", message: "done" };
const noClaim = { ok: false, code: "NO_CLAIMABLE_JOB", message: "none" };
const sleep = vi.fn(async (_ms: number) => {});

describe("fulfillment follow-through after payment", () => {
  beforeEach(() => { vi.resetAllMocks(); sleep.mockImplementation(async () => {}); });

  it("keeps checking a supplier that accepted the order until the account arrives", async () => {
    mocks.process.mockResolvedValueOnce(pending).mockResolvedValueOnce(pending).mockResolvedValueOnce(delivered);
    await expect(processFulfillmentJobUntilSettled("job-1", "PAYOS_WEBHOOK_KICK", { sleep })).resolves.toBe(delivered);
    expect(mocks.process).toHaveBeenCalledTimes(3);
    expect(mocks.process).toHaveBeenCalledWith("job-1", "PAYOS_WEBHOOK_KICK");
    expect(sleep).toHaveBeenCalledWith(4_000);
  });

  it("runs once when the order is settled right away", async () => {
    mocks.process.mockResolvedValue(delivered);
    await processFulfillmentJobUntilSettled("job-1", "KICK", { sleep });
    expect(mocks.process).toHaveBeenCalledOnce();
    expect(sleep).not.toHaveBeenCalled();
  });

  it("stops when the worker settled the job instead", async () => {
    mocks.process.mockResolvedValueOnce(pending).mockResolvedValue(noClaim);
    await processFulfillmentJobUntilSettled("job-1", "KICK", { sleep });
    expect(mocks.process).toHaveBeenCalledTimes(3);
  });

  it("hands over to the worker queue when the time budget runs out", async () => {
    let now = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    sleep.mockImplementation(async (ms: number) => { now += ms; });
    mocks.process.mockResolvedValue(pending);
    await processFulfillmentJobUntilSettled("job-1", "KICK", { sleep, stepMs: 4_000, budgetMs: 40_000 });
    expect(mocks.process).toHaveBeenCalledTimes(11);
    vi.restoreAllMocks();
  });
});
