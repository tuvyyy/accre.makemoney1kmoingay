import { NextResponse } from "next/server";
import { getAccountOrdersForCustomer } from "@/lib/db";
import { getCustomerSession } from "@/lib/auth/session";

export async function GET() {
  const session = await getCustomerSession();
  if (!session) {
    return NextResponse.json(
      { ok: false, message: "Customer session is missing or invalid" },
      { status: 401 },
    );
  }

  const orders = await getAccountOrdersForCustomer(session.customer_id);

  return NextResponse.json({
    ok: true,
    data: orders,
  });
}
