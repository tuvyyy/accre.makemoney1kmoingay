import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import {
  getNextPendingFulfillmentJobs,
  processFulfillmentJob,
  recoverStaleFulfillmentLocks,
} from "@/lib/services/fulfillment-job-service";

export async function POST(request: Request) {
  const authError = requireCronSecret(request);

  if (authError) {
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
  }

  return NextResponse.json({
    ok: true,
    processed: results.length,
    results,
    recoveredUnknown,
  });
}
