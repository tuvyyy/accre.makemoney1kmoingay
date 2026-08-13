import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminSupportCaseDetail } from "@/lib/db/support-cases";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { createAndExecuteSupportCaseReplacement } from "@/lib/services/support-case-replacement-service";
import { supportCaseErrorResponse } from "@/lib/support-case-http";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const authError = enforceRequestBodyLimit(request, 4 * 1024)
    ?? await requireAdminApi(request, { mutation: true, reauth: true });
  if (authError) return authError;
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  const body = await request.json().catch(() => null) as { provider_product_id?: unknown } | null;
  const providerProductId = typeof body?.provider_product_id === "string" ? body.provider_product_id : "";
  if (!UUID.test(providerProductId)) {
    return NextResponse.json({ ok: false, message: "Sản phẩm nguồn không hợp lệ." }, { status: 400 });
  }
  const { caseCode } = await params;
  try {
    const result = await createAndExecuteSupportCaseReplacement({
      caseCode,
      providerProductId,
      admin: {
        actorId: session.adminId,
        authSessionId: session.sessionId,
        ip: clientAddress(request),
        userAgent: request.headers.get("user-agent"),
      },
    });
    return NextResponse.json({ ok: true, duplicate: result.duplicate, data: await getAdminSupportCaseDetail(caseCode) });
  } catch (error) {
    return supportCaseErrorResponse(error, true);
  }
}
