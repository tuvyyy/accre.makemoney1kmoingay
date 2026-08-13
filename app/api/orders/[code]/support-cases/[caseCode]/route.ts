import { NextResponse } from "next/server";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { getAuthorizedSupportOrderId, getSupportCaseByCodeForOrder } from "@/lib/db/support-cases";
import { cancelCustomerSupportCase, getPublicSupportCase } from "@/lib/services/support-case-service";
import { clientAddress } from "@/lib/security/request";
import { supportCaseErrorResponse } from "@/lib/support-case-http";

export async function GET(request: Request, { params }: { params: Promise<{ code: string; caseCode: string }> }) {
  const { code, caseCode } = await params;
  const authorization = await getOrderAuthorization(request, undefined, code);
  const orderId = await getAuthorizedSupportOrderId({ orderCode: code, ...authorization });
  if (!orderId) return NextResponse.json({ ok: false, message: "Không tìm thấy yêu cầu hoặc bạn không có quyền truy cập." }, { status: 404 });
  const supportCase = await getSupportCaseByCodeForOrder(caseCode, orderId);
  if (!supportCase) return NextResponse.json({ ok: false, message: "Không tìm thấy yêu cầu hoặc bạn không có quyền truy cập." }, { status: 404 });
  return NextResponse.json({ ok: true, data: await getPublicSupportCase(supportCase) });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ code: string; caseCode: string }> }) {
  const csrfError = await requirePreauthCsrf(request);
  if (csrfError) return csrfError;
  const { code, caseCode } = await params;
  const authorization = await getOrderAuthorization(request, undefined, code);
  const orderId = await getAuthorizedSupportOrderId({ orderCode: code, ...authorization });
  if (!orderId) return NextResponse.json({ ok: false, message: "Không tìm thấy yêu cầu hoặc bạn không có quyền truy cập." }, { status: 404 });
  try {
    await cancelCustomerSupportCase({
      caseCode,
      authorization,
      audit: { actorId: authorization.customerId, ip: clientAddress(request), userAgent: request.headers.get("user-agent") },
    });
    const supportCase = await getSupportCaseByCodeForOrder(caseCode, orderId);
    return NextResponse.json({ ok: true, data: supportCase ? await getPublicSupportCase(supportCase) : null });
  } catch (error) {
    return supportCaseErrorResponse(error);
  }
}
