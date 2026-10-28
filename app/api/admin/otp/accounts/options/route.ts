import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { listPortalAccountOptions } from "@/lib/otp/portal-service";
import { portalError, portalHeaders, portalUnavailable } from "@/lib/otp/portal-http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const blocked = portalUnavailable() ?? await requireAdminApi(request, { permission: "customers.write" });
  if (blocked) return blocked;
  try {
    const search = new URL(request.url).searchParams.get("search") || "";
    return NextResponse.json(await listPortalAccountOptions(search), { headers: portalHeaders });
  } catch (error) {
    return portalError(error, { admin: true, operation: "admin_otp_account_options" });
  }
}
