import { NextResponse } from "next/server";
import { getCustomerSession, requireCsrf } from "@/lib/auth/session";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { addCustomerSupportMessage, getPublicSupportCase } from "@/lib/services/support-case-service";
import { getSupportCaseByCodeForCustomer } from "@/lib/db/support-cases";
import { parseSupportMessage } from "@/lib/validations/support-case";
import { supportCaseErrorResponse } from "@/lib/support-case-http";

export async function POST(request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requireCsrf(request, "customer");
  if (blocked) return blocked;
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });
  const limit = await consumeRateLimit({ scope: "support-case-message", subject: `customer:${session.customer_id}`, limit: 20, windowSeconds: 900 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Bạn gửi tin quá nhanh. Vui lòng thử lại sau." }, { status: 429 });
  const message = parseSupportMessage(await request.json().catch(() => null));
  if (!message) return NextResponse.json({ ok: false, message: "Nội dung phản hồi không hợp lệ." }, { status: 400 });
  const { caseCode } = await params;
  try {
    await addCustomerSupportMessage({
      caseCode, authorization: { customerId: session.customer_id }, message,
      audit: { ip: clientAddress(request), userAgent: request.headers.get("user-agent") },
    });
    const supportCase = await getSupportCaseByCodeForCustomer(caseCode, session.customer_id);
    return NextResponse.json({ ok: true, data: supportCase ? await getPublicSupportCase(supportCase) : null });
  } catch (error) {
    return supportCaseErrorResponse(error);
  }
}
