import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getLocalInventoryReplacementOptions } from "@/lib/services/support-case-replacement-service";
import { supportCaseErrorResponse } from "@/lib/support-case-http";

export async function GET(request: Request, { params }: { params: Promise<{ caseCode: string }> }) {
  const authError = await requireAdminApi(request, { permission: "support.read" });
  if (authError) return authError;
  const { caseCode } = await params;
  try {
    return NextResponse.json({ ok: true, data: await getLocalInventoryReplacementOptions(caseCode) });
  } catch (error) {
    return supportCaseErrorResponse(error, true);
  }
}
