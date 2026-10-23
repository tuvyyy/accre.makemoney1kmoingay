import { NextResponse } from "next/server";
import { requireAdminApi, requireEmergencyServerSecret } from "@/lib/api-auth";
import { processFulfillmentJob } from "@/lib/services/fulfillment-job-service";
import { scheduleTelegramOrderNotifications } from "@/lib/telegram/order-notifications";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const emergencyError = requireEmergencyServerSecret(request);
  if (emergencyError) {
    const authError = await requireAdminApi(request, { permission: "fulfillment.write", mutation: true, reauth: true });
    if (authError) return authError;
  }

  const { id } = await params;
  const result = await processFulfillmentJob(id, "ADMIN");
  scheduleTelegramOrderNotifications({ fulfillmentJobId: id });

  return NextResponse.json({ ok: true, result });
}
