import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminPaymentEvents } from "@/lib/db/orders";

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "finance.read" });

  if (authError) {
    return authError;
  }

  const paymentEvents = await getAdminPaymentEvents();

  return NextResponse.json({ paymentEvents });
}
