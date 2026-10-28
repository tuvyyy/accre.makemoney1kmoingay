import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getPortalAdminData } from "@/lib/otp/portal-service";
import {
  portalError,
  portalHeaders,
  portalUnavailable,
} from "@/lib/otp/portal-http";
export { POST } from "@/app/api/admin/users/route";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const blocked =
    portalUnavailable() ??
    (await requireAdminApi(request, { permission: "customers.read" }));
  if (blocked) return blocked;
  try {
    const q = new URL(request.url).searchParams;
    return NextResponse.json(
      {
        ok: true,
        ...(await getPortalAdminData({
          query: q.get("q") ?? "",
          customerId: q.get("customerId") ?? "",
          accountEmail: q.get("account") ?? "",
          from: q.get("from") ?? "",
          to: q.get("to") ?? "",
          page: Number(q.get("page")) || 1,
        })),
      },
      { headers: portalHeaders },
    );
  } catch (error) {
    return portalError(error, { admin: true, operation: "admin_customer_otp_details" });
  }
}
