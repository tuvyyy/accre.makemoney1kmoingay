import { after, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { processFulfillmentJobUntilSettled } from "@/lib/services/fulfillment-follow-through";
import { retryFulfillmentJob } from "@/lib/services/fulfillment-job-service";

export const maxDuration = 60;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const authError = await requireAdminApi(request, { permission: "fulfillment.write", mutation: true, reauth: true });

  if (authError) {
    return authError;
  }

  const { code } = await params;
  const result = await retryFulfillmentJob(code, "ADMIN");
  // Start delivery right away, like the payOS webhook does. The worker queue
  // remains the fallback if this attempt is cut short.
  const jobId = "jobId" in result ? result.jobId : undefined;
  if (jobId) {
    after(async () => {
      try {
        await processFulfillmentJobUntilSettled(jobId, "ADMIN_QUEUE_KICK");
      } catch (error) {
        console.error("Admin fulfillment queue kick failed", {
          orderCode: code, error: error instanceof Error ? error.message.slice(0, 160) : "UNKNOWN_ERROR",
        });
      }
    });
  }

  return NextResponse.json({
    ok: result.ok !== false,
    result,
  });
}
