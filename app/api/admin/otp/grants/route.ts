import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import {
  PortalInputError,
  managePortalGrant,
  updatePortalGrant,
} from "@/lib/otp/portal-service";
import {
  portalError,
  portalHeaders,
  portalUnavailable,
} from "@/lib/otp/portal-http";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { writeAuditLog } from "@/lib/security/audit";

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
    const session = await getAdminSession();
    if (["UPDATE", "RENEW", "REVOKE"].includes(body?.action) && typeof body.grantId === "string"
      && typeof body.customerId === "string" && typeof body.expectedExpiresAt === "string"
      && (body.action !== "UPDATE" || typeof body.expiresAt === "string")) {
      const data = await managePortalGrant({ action: body.action, grantId: body.grantId, customerId: body.customerId,
        expectedExpiresAt: body.expectedExpiresAt, expiresAt: body.expiresAt }, session?.adminId);
      return NextResponse.json({ ok: true, data }, { headers: portalHeaders });
    }
    let grantId: string;
    if (
      body?.action === "ASSIGN" &&
      typeof body.customerId === "string" &&
      typeof body.email === "string" &&
      typeof body.expiresAt === "string"
    ) {
      grantId = (await updatePortalGrant(body)).id;
    } else throw new PortalInputError("Yêu cầu cấp quyền không hợp lệ.");
    await writeAuditLog({
      eventType: `ADMIN_OTP_GRANT_${body.action}`,
      actorType: "ADMIN",
      actorId: session?.adminId,
      outcome: "SUCCESS",
      metadata: { grantId },
    });
    return NextResponse.json({ ok: true }, { headers: portalHeaders });
  } catch (error) {
    return portalError(error, { admin: true, operation: "admin_otp_grant_update" });
  }
}
