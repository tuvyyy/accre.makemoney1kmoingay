import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { retryFulfillmentJob } from "@/lib/services/fulfillment-job-service";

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

  return NextResponse.json({
    ok: result.ok !== false,
    result,
  });
}
