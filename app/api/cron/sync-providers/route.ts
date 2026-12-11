import { after, NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/api-auth";
import { database } from "@/lib/database";
import { env } from "@/lib/env";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";
import { validProviderSyncWorkerSignature } from "@/lib/security/provider-sync-worker-auth";
import { writeAuditLog } from "@/lib/security/audit";
import {
  claimProviderSyncLock,
  isProviderSyncConfigured,
  PROVIDER_SYNC_SCRIPTS,
  runProviderSyncScript,
  supportsProviderSyncStatusColumns,
} from "@/lib/services/provider-sync-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

const DEFAULT_SYNC_INTERVAL_MINUTES = 15;

type CandidateProvider = {
  id: string;
  code: string;
  last_sync_status: string;
  last_synced_at: string | null;
};

async function run(request: Request) {
  const authError = requireCronSecret(request);
  const signedWorker = validProviderSyncWorkerSignature(request, env.cronSecret);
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

  const supportsSyncStatus = await supportsProviderSyncStatusColumns();
  const supportedCodes = requestedCode ? [requestedCode] : Object.keys(PROVIDER_SYNC_SCRIPTS);
  const configuredCodes = supportedCodes.filter(isProviderSyncConfigured);

  if (configuredCodes.length === 0) {
    return NextResponse.json(
      { ok: true, queued: false, reason: "NO_CONFIGURED_PROVIDERS" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const candidates = await database()<CandidateProvider[]>`
    select id, code,
      coalesce(to_jsonb(p)->>'last_sync_status', 'NEVER') as last_sync_status,
      to_jsonb(p)->>'last_synced_at' as last_synced_at
    from private.providers p
    where code = any(${configuredCodes})
      and is_active = true
      and archived_at is null
    order by last_synced_at asc nulls first, created_at asc
  `;

  const now = Date.now();
  const dueMs = DEFAULT_SYNC_INTERVAL_MINUTES * 60_000;
  const target = candidates.find((provider) => {
    const lastMs = provider.last_synced_at ? new Date(provider.last_synced_at).getTime() : 0;
    const lockMs = provider.code === "ROBOTICVN" ? 180_000 : 120_000;
    if (provider.last_sync_status === "RUNNING" && lastMs && now - lastMs < lockMs) {
      return false;
    }
    if (requestedCode) return true;
    return !lastMs || now - lastMs >= dueMs;
  });

  if (!target) {
    return NextResponse.json(
      { ok: true, queued: false, reason: "ALL_PROVIDERS_FRESH" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const scriptName = PROVIDER_SYNC_SCRIPTS[target.code];
  const claimed = await claimProviderSyncLock(target.id, target.code, supportsSyncStatus);
  if (!claimed) {
    return NextResponse.json(
      { ok: true, queued: false, providerCode: target.code, reason: "ALREADY_RUNNING" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  await writeAuditLog({
    eventType: "CRON_PROVIDER_SYNC_QUEUED",
    actorType: "SYSTEM",
    outcome: "SUCCESS",
    entityType: "PROVIDER",
    entityId: target.id,
    metadata: { providerCode: target.code },
  });

  after(() =>
    runProviderSyncScript({
      providerCode: target.code,
      providerId: target.id,
      scriptName,
      supportsSyncStatus,
    }).then(() => undefined),
  );

  return NextResponse.json(
    {
      ok: true,
      queued: true,
      providerCode: target.code,
      message: `Đã bắt đầu đồng bộ tự động kho ${target.code}`,
    },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = run;
export const POST = run;
