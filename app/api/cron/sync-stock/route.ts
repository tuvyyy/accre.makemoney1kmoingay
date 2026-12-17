import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { env } from "@/lib/env";
import { validProviderSyncWorkerSignature } from "@/lib/security/provider-sync-worker-auth";
import { syncProviderStock } from "@/lib/services/provider-stock-sync";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  const authError = requireCronSecret(request);
  const key = process.env.PROVIDER_SYNC_WORKER_SECRET?.trim() ?? "";
  const signed = (secret: string) => validProviderSyncWorkerSignature(request, secret, Date.now(), "provider-stock");
  if (authError && !signed(env.cronSecret) && !(key.length >= 32 && signed(key))) return authError;
  try {
    const results = await syncProviderStock();
    const ok = results.every(result => result.ok);
    return NextResponse.json({ ok, results }, { status: ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ ok: false, error: "STOCK_SYNC_FAILED" }, { status: 503 });
  }
}
