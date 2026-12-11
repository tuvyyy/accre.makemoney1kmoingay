import { after, NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { env } from "@/lib/env";
import { validFulfillmentWorkerSignature } from "@/lib/security/fulfillment-worker-auth";
import {
  getNextPendingFulfillmentJobs,
  processFulfillmentJob,
  recoverStaleFulfillmentLocks,
} from "@/lib/services/fulfillment-job-service";
import { runAdminAlertCycle } from "@/lib/services/admin-alert-service";
import { scheduleTelegramOrderNotifications } from "@/lib/telegram/order-notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request) {
  const authError = requireCronSecret(request);
  const signedWorker = validFulfillmentWorkerSignature(request, env.cronSecret);

  if (authError && !signedWorker) {
    return authError;
  }

  const jobs = await getNextPendingFulfillmentJobs(5);
  const recoveredUnknown = await recoverStaleFulfillmentLocks(10);
  const results = [];

  for (const job of jobs) {
    results.push({
      jobId: job.id,
      result: await processFulfillmentJob(job.id, "CRON"),
    });
    scheduleTelegramOrderNotifications({ orderCode: job.order_code });
  }

  // Notify the operator immediately after a failed or ambiguous fulfillment
  // attempt without extending the fulfillment worker response time. The
  // dedicated cron route remains the safety net for other events.
  after(async () => {
    try {
      await runAdminAlertCycle(25);
    } catch (error) {
      console.error("Post-fulfillment admin alert kick failed", {
        error: error instanceof Error ? error.message.slice(0, 160) : "UNKNOWN_ERROR",
      });
    }
  });

  return NextResponse.json(
    {
      ok: true,
      processed: results.length,
      results: signedWorker ? undefined : results,
      recoveredUnknown,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = run;
export const POST = run;
