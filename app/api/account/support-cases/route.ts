import { NextResponse } from "next/server";
import { getCustomerSession, requireCsrf } from "@/lib/auth/session";
import { getPublicSupportCaseList, createSupportCase, getPublicSupportCase } from "@/lib/services/support-case-service";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { parseSupportCaseCreateBody } from "@/lib/validations/support-case";
import { supportCaseErrorResponse } from "@/lib/support-case-http";

export async function GET() {
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  return NextResponse.json({ ok: true, data: await getPublicSupportCaseList({ customerId: session.customer_id }) });
}

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024) ?? await requireCsrf(request, "customer");
  if (blocked) return blocked;
  const session = await getCustomerSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  const limit = await consumeRateLimit({ scope: "support-case-create", subject: `customer:${session.customer_id}`, limit: 5, windowSeconds: 900 });
  if (!limit.allowed) return NextResponse.json({ ok: false, message: "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau." }, { status: 429 });
  const parsed = parseSupportCaseCreateBody(await request.json().catch(() => null));
  if (!parsed.ok || !parsed.data.orderCode) {
    return NextResponse.json({ ok: false, message: parsed.ok ? "Mã đơn không hợp lệ." : parsed.message }, { status: 400 });
  }
  try {
    const result = await createSupportCase({
      orderCode: parsed.data.orderCode,
      issueType: parsed.data.issueType,
      subject: parsed.data.subject,
      description: parsed.data.description,
      authorization: { customerId: session.customer_id },
      audit: {
        actorId: session.customer_id, authSessionId: session.session_id,
        ip: clientAddress(request), userAgent: request.headers.get("user-agent"),
      },
    });
    return NextResponse.json({ ok: true, duplicate: result.duplicate, data: await getPublicSupportCase(result.supportCase) }, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return supportCaseErrorResponse(error);
  }
}
