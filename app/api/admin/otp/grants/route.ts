import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import {
  PortalInputError,
  revokePortalGrant,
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
    let grantId: string;
    if (body?.action === "REVOKE" && typeof body.grantId === "string") {
      await revokePortalGrant(body.grantId);
      grantId = body.grantId;
    } else if (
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
      actorId: (await getAdminSession())?.adminId,
      outcome: "SUCCESS",
      metadata: { grantId },
    });
    return NextResponse.json({ ok: true }, { headers: portalHeaders });
  } catch (error) {
    return portalError(error, { admin: true, operation: "admin_otp_grant_update" });
  }
}
