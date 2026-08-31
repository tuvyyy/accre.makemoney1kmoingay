import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminSupportCaseDetail } from "@/lib/db/support-cases";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { applyAdminSupportCaseCommand } from "@/lib/services/support-case-service";
import { supportCaseErrorResponse } from "@/lib/support-case-http";
import { parseAdminSupportCommand } from "@/lib/validations/support-case";

export async function GET(request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const authError = await requireAdminApi(request, { permission: "support.read" });
  if (authError) return authError;
  const { caseCode } = await params;
  const detail = await getAdminSupportCaseDetail(caseCode);
  return detail
    ? NextResponse.json({ ok: true, data: detail })
    : NextResponse.json({ ok: false, message: "Không tìm thấy yêu cầu." }, { status: 404 });
}

export async function POST(request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const authError = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "support.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });
  const parsed = parseAdminSupportCommand(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });
  const { caseCode } = await params;
  try {
    await applyAdminSupportCaseCommand({
      caseCode,
      command: parsed.data,
      admin: {
        actorId: session.adminId, authSessionId: session.sessionId,
        ip: clientAddress(request), userAgent: request.headers.get("user-agent"),
      },
    });
    return NextResponse.json({ ok: true, data: await getAdminSupportCaseDetail(caseCode) });
  } catch (error) {
    return supportCaseErrorResponse(error, true);
  }
}
