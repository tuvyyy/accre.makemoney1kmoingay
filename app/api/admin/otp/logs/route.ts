import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getOtpRequestLogs, parseOtpLogFilters } from "@/lib/otp/request-log-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "customers.read" });
  if (authError) return authError;

  let filters;
  try { filters = parseOtpLogFilters(new URL(request.url).searchParams); }
  catch (error) { return NextResponse.json({ message: error instanceof Error ? error.message : "Bộ lọc không hợp lệ." }, { status: 400 }); }
  return NextResponse.json(await getOtpRequestLogs(filters), { headers: { "Cache-Control": "private, no-store" } });
}
