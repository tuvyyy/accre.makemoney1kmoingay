import { NextResponse } from "next/server";
import { getCustomerSession, requireCsrf } from "@/lib/auth/session";
import { getSupportCaseByCodeForCustomer } from "@/lib/db/support-cases";
import { cancelCustomerSupportCase, getPublicSupportCase } from "@/lib/services/support-case-service";
import { clientAddress } from "@/lib/security/request";
import { supportCaseErrorResponse } from "@/lib/support-case-http";

export async function GET(_request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  const { caseCode } = await params;
  const supportCase = await getSupportCaseByCodeForCustomer(caseCode, session.customer_id);
  if (!supportCase) return NextResponse.json({ ok: false, message: "Không tìm thấy yêu cầu hoặc bạn không có quyền truy cập." }, { status: 404 });
  return NextResponse.json({ ok: true, data: await getPublicSupportCase(supportCase) });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const csrfError = await requireCsrf(request, "customer");
  if (csrfError) return csrfError;
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  const { caseCode } = await params;
  try {
    await cancelCustomerSupportCase({
      caseCode,
      authorization: { customerId: session.customer_id },
      audit: {
        actorId: session.customer_id,
        authSessionId: session.session_id,
        ip: clientAddress(request),
        userAgent: request.headers.get("user-agent"),
      },
    });
    const supportCase = await getSupportCaseByCodeForCustomer(caseCode, session.customer_id);
    return NextResponse.json({ ok: true, data: supportCase ? await getPublicSupportCase(supportCase) : null });
  } catch (error) {
    return supportCaseErrorResponse(error);
  }
}
