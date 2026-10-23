import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import {
  createPhoneCustomer,
  getPortalAdminData,
} from "@/lib/otp/portal-service";
import {
  portalError,
  portalHeaders,
  portalUnavailable,
} from "@/lib/otp/portal-http";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { writeAuditLog } from "@/lib/security/audit";
import { getAdminSession } from "@/lib/auth/session";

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
    return portalError(error);
  }
}
export async function POST(request: Request) {
  const blocked =
    portalUnavailable() ??
    enforceRequestBodyLimit(request, 8192) ??
    (await requireAdminApi(request, {
      permission: "customers.write",
      mutation: true,
    }));
  if (blocked) return blocked;
  try {
    const body = await request.json().catch(() => null);
    const customer = await createPhoneCustomer(
      typeof body?.name === "string" ? body.name : "",
      typeof body?.phone === "string" ? body.phone : "",
      typeof body?.password === "string" ? body.password : "",
      "APPROVED",
    );
    await writeAuditLog({
      eventType: "ADMIN_OTP_CUSTOMER_CREATED",
      actorType: "ADMIN",
      actorId: (await getAdminSession())?.adminId,
      outcome: "SUCCESS",
      metadata: { customerId: customer.id },
    });
    return NextResponse.json(
      { ok: true, customer },
      { headers: portalHeaders },
    );
  } catch (error) {
    return portalError(error);
  }
}
