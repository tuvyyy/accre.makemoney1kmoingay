import { NextResponse } from "next/server";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { requirePreauthCsrf } from "@/lib/auth/session";
import { getAuthorizedSupportOrderId } from "@/lib/db/support-cases";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupportCase, getPublicSupportCase, getPublicSupportCaseList } from "@/lib/services/support-case-service";
import { supportCaseErrorResponse } from "@/lib/support-case-http";
import { parseSupportCaseCreateBody } from "@/lib/validations/support-case";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const authorization = await getOrderAuthorization(request, undefined, code);
  const orderId = await getAuthorizedSupportOrderId({ orderCode: code, ...authorization });
  if (!orderId) return NextResponse.json({ ok: false, message: "Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập." }, { status: 404 });
  return NextResponse.json({ ok: true, data: await getPublicSupportCaseList({ orderId }) });
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requirePreauthCsrf(request);
  if (blocked) return blocked;
  const { code } = await params;
  const authorization = await getOrderAuthorization(request, undefined, code);
  const subject = authorization.customerId ? `customer:${authorization.customerId}` : `ip:${clientAddress(request)}`;
  const limit = await consumeRateLimit({ scope: "support-case-create", subject, limit: 5, windowSeconds: 900 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau." }, { status: 429 });
  const parsed = parseSupportCaseCreateBody(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });
  try {
    const result = await createSupportCase({
      orderCode: code, issueType: parsed.data.issueType, subject: parsed.data.subject,
      description: parsed.data.description, authorization,
      audit: { actorId: authorization.customerId, ip: clientAddress(request), userAgent: request.headers.get("user-agent") },
    });
    return NextResponse.json({ ok: true, duplicate: result.duplicate, data: await getPublicSupportCase(result.supportCase) }, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return supportCaseErrorResponse(error);
  }
}
