import { NextResponse } from "next/server";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { getAuthorizedSupportOrderId, getSupportCaseByCodeForOrder } from "@/lib/db/support-cases";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { addCustomerSupportMessage, getPublicSupportCase } from "@/lib/services/support-case-service";
import { supportCaseErrorResponse } from "@/lib/support-case-http";
import { parseSupportMessage } from "@/lib/validations/support-case";

export async function POST(request: Request, { params }: { params: Promise<{ code: string; caseCode: string }> }) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const { code, caseCode } = await params;
  const authorization = await getOrderAuthorization(request, undefined, code);
  const limit = await consumeRateLimit({ scope: "support-case-message", subject: authorization.customerId ?? clientAddress(request), limit: 20, windowSeconds: 900 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Bạn gửi tin quá nhanh. Vui lòng thử lại sau." }, { status: 429 });
  const message = parseSupportMessage(await request.json().catch(() => null));
  if (!message) return NextResponse.json({ ok: false, message: "Nội dung phản hồi không hợp lệ." }, { status: 400 });
  try {
    await addCustomerSupportMessage({ caseCode, authorization, message, audit: { ip: clientAddress(request), userAgent: request.headers.get("user-agent") } });
    const orderId = await getAuthorizedSupportOrderId({ orderCode: code, ...authorization });
    const supportCase = orderId ? await getSupportCaseByCodeForOrder(caseCode, orderId) : null;
    return NextResponse.json({ ok: true, data: supportCase ? await getPublicSupportCase(supportCase) : null });
  } catch (error) {
    return supportCaseErrorResponse(error);
  }
}
