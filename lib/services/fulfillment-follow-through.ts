import "server-only";
import { processFulfillmentJob } from "@/lib/services/fulfillment-job-service";

type FollowThroughOptions = {
  stepMs?: number;
  budgetMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function resultStatus(result: unknown) {
  const value = result && typeof result === "object" ? result as { status?: unknown; code?: unknown } : {};
  return { status: value.status, code: value.code };
}

/**
 * Runs a fulfillment job right after payment and keeps checking a supplier that
 * accepted the order but has not handed over the account yet, so the customer
 * gets it in seconds instead of waiting for the 15-second worker tick. The
 * worker queue stays the fallback once the time budget runs out.
 */
export async function processFulfillmentJobUntilSettled(
  jobId: string,
  actor: string,
  { stepMs = 4_000, budgetMs = 40_000, sleep = wait }: FollowThroughOptions = {},
) {
  const started = Date.now();
  let result = await processFulfillmentJob(jobId, actor);
  let waitingOnProvider = resultStatus(result).status === "PENDING_PROVIDER";
  let missedClaims = 0;
  while (waitingOnProvider && Date.now() - started + stepMs <= budgetMs) {
    await sleep(stepMs);
    result = await processFulfillmentJob(jobId, actor);
    const { status, code } = resultStatus(result);
    // NO_CLAIMABLE_JOB can mean the worker holds the job right now or its next
    // check is a moment away; twice in a row means someone else settled it.
    missedClaims = code === "NO_CLAIMABLE_JOB" ? missedClaims + 1 : 0;
    waitingOnProvider = status === "PENDING_PROVIDER" || (missedClaims > 0 && missedClaims < 2);
  }
  return result;
}
