import { after, NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { env } from "@/lib/env";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";
import { validProviderSyncWorkerSignature } from "@/lib/security/provider-sync-worker-auth";
import { writeAuditLog } from "@/lib/security/audit";
import {
  claimDueProviderSyncs,
  isProviderSyncConfigured,
  PROVIDER_SYNC_SCRIPTS,
  runProviderSyncScript,
} from "@/lib/services/provider-sync-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

const headers = { "Cache-Control": "no-store" };

async function run(request: Request) {
  const authError = requireCronSecret(request);
  const syncSecret = process.env.PROVIDER_SYNC_WORKER_SECRET?.trim() ?? "";
  const signedWorker = validProviderSyncWorkerSignature(request, env.cronSecret)
    || (syncSecret.length >= 32 && validProviderSyncWorkerSignature(request, syncSecret));
  if (authError && !signedWorker) {
    return authError;
  }

  const searchParams = new URL(request.url).searchParams;
  const requestedCode = searchParams.get("provider_code")?.trim().toUpperCase() ?? "";
  if (requestedCode) {
    if (isProviderDisconnected(requestedCode)) {
      return NextResponse.json({ ok: false, message: "Kết nối API kho này đã được gỡ." }, { status: 410 });
    }
    if (!PROVIDER_SYNC_SCRIPTS[requestedCode]) {
      return NextResponse.json({ ok: false, message: "Kho này không hỗ trợ đồng bộ tự động" }, { status: 400 });
    }
  }

  const supportedCodes = requestedCode ? [requestedCode] : Object.keys(PROVIDER_SYNC_SCRIPTS);
  const configuredCodes = supportedCodes.filter(code => !isProviderDisconnected(code) && isProviderSyncConfigured(code));
  if (!configuredCodes.length) {
    return NextResponse.json({ ok: true, queued: false, reason: "NO_CONFIGURED_PROVIDERS" }, { headers });
  }

  // The Vault signature covers the scheduler timestamp, not the query string.
  // Only the bearer-authenticated operator may force an early refresh.
  const claimed = await claimDueProviderSyncs(configuredCodes, !authError && Boolean(requestedCode));
  if (!claimed.length) {
    return NextResponse.json({ ok: true, queued: false, reason: "ALL_PROVIDERS_FRESH" }, { headers });
  }

  after(async () => {
    // Independent suppliers must not consume each other's time budget.
    await Promise.allSettled(claimed.map(async ({ id, code }) => {
      try {
        await writeAuditLog({
          eventType: "CRON_PROVIDER_SYNC_QUEUED", actorType: "SYSTEM", outcome: "SUCCESS",
          entityType: "PROVIDER", entityId: id, metadata: { providerCode: code },
        });
        const result = await runProviderSyncScript({
          providerCode: code, providerId: id, scriptName: PROVIDER_SYNC_SCRIPTS[code], supportsSyncStatus: true,
        });
        console.info("Provider catalog sync", { code, ok: result.ok, productsSynced: result.productsSynced });
      } catch {
        console.error("Provider catalog sync interrupted", { code });
      }
    }));
  });

  const providerCodes = claimed.map(row => row.code);
  return NextResponse.json({
    ok: true, queued: true, providerCode: providerCodes[0], providerCodes,
    message: `Đã bắt đầu đồng bộ tự động kho ${providerCodes.join(", ")}`,
  }, { status: 202, headers });
}

export const GET = run;
export const POST = run;
