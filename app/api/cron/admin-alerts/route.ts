import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { runAdminAlertCycle } from "@/lib/services/admin-alert-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request) {
  const authError = requireCronSecret(request);
  if (authError) return authError;

  const result = await runAdminAlertCycle(50);
  return NextResponse.json({ ok: true, ...result }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export const GET = run;
export const POST = run;
