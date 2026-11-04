import { after, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { requireAdminApi } from "@/lib/api-auth";
import { getProviders } from "@/lib/db/providers";
import { database } from "@/lib/database";
import { getProviderBalance, getProviderBalances } from "@/lib/services/provider-balances";
import { getAdminSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

const SYNC_TIMEOUT_MS = 25_000;
type SyncStats = { errors: number } | { products_synced: number };
const SYNC_SCRIPTS: Record<string, string> = {
  CANBOSO: "sync-canboso.mjs",
  SUNNYCAPCUT: "sync-sunnycapcut.mjs",
  ROBOTICVN: "sync-roboticvn.mjs",
};

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "providers.read" });

  if (authError) {
    return authError;
  }

  const searchParams = new URL(request.url).searchParams;
  const includeBalances = searchParams.get("include_balances") === "true";
  const includeBalance = searchParams.get("include_balance") === "true";
  const refreshBalances = searchParams.get("refresh_balances") === "true";
  const providerCode = searchParams.get("provider_code")?.trim().toUpperCase() ?? "";
  if (isProviderDisconnected(providerCode)) return NextResponse.json({ ok: false, message: "Kết nối API kho này đã được gỡ." }, { status: 410 });
  if (providerCode && !/^[A-Z0-9_-]{1,64}$/.test(providerCode)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  const balances = includeBalances ? await getProviderBalances({ forceRefresh: refreshBalances }) : undefined;
  const balance = includeBalance && providerCode ? await getProviderBalance(providerCode, { forceRefresh: refreshBalances }) : undefined;
  const allProviders = await getProviders();
  const providers = providerCode ? allProviders.filter((provider) => provider.code === providerCode) : allProviders;

  return NextResponse.json({
    ok: true,
    data: providers,
    balance,
    balances,
  });
}

async function updateSyncStatus(
  providerId: string,
  supportsSyncStatus: boolean,
  status: "SUCCESS" | "FAILED",
  message: string,
  stats: SyncStats,
) {
  if (!supportsSyncStatus) return;

  await database()`
    update private.providers set last_sync_status = ${status}, last_synced_at = now(),
      last_sync_message = ${message}, last_sync_stats = ${database().json(stats)}, updated_at = now()
    where id = ${providerId}
  `;
}

async function touchCatalogRevision(providerCode: string) {
  await database()`
    insert into private.settings (key, value, description)
    values (
      'catalog_revision',
      ${database().json({ id: randomUUID(), provider: providerCode, synced_at: new Date().toISOString() })},
      'Public catalog change revision'
    )
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
}

function startProviderSync({
  providerCode,
  providerId,
  scriptName,
  supportsSyncStatus,
}: {
  providerCode: string;
  providerId: string;
  scriptName: string;
  supportsSyncStatus: boolean;
}) {
  return new Promise<void>((resolve) => {
  const scriptPath = path.join(process.cwd(), "scripts", scriptName);
  const child = execFile(process.execPath, [scriptPath], {
    cwd: process.cwd(),
    env: process.env,
    maxBuffer: 256 * 1024,
    timeout: providerCode === "ROBOTICVN" ? 150_000 : SYNC_TIMEOUT_MS,
    windowsHide: true,
  }, (error, stdout, stderr) => {
    void (async () => {
      if (!error) {
        const synced = Number(stdout.match(/Synced\s+(\d+)/i)?.[1] ?? 0);
        await Promise.all([
          updateSyncStatus(
            providerId,
            supportsSyncStatus,
            "SUCCESS",
            `Đã đồng bộ ${synced} sản phẩm`,
            { products_synced: synced },
          ),
          touchCatalogRevision(providerCode),
          writeAuditLog({
            eventType: "PROVIDER_SYNC_SUCCESS", actorType: "SYSTEM", outcome: "SUCCESS",
            entityType: "PROVIDER", entityId: providerId,
            metadata: { providerCode, productsSynced: synced },
          }),
        ]);
        return;
      }

      const detail = stderr.trim() || error.message;
      const safeMessage = detail.replace(/[\r\n]+/g, " ").slice(0, 240) || "Đồng bộ thất bại";
      await updateSyncStatus(providerId, supportsSyncStatus, "FAILED", safeMessage, { errors: 1 });
      await writeAuditLog({
        eventType: "PROVIDER_API_ERROR", actorType: "SYSTEM", outcome: "FAILURE",
        entityType: "PROVIDER", entityId: providerId,
        metadata: { providerCode, operation: "SYNC", errorCode: (error as NodeJS.ErrnoException).code ?? "SYNC_FAILED" },
      });
    })().catch((syncError) => {
      console.error("Could not finalize provider sync", syncError);
    }).finally(resolve);
  });

  child.unref();
  });
}

export async function POST(request: Request) {
  const authError = await requireAdminApi(request, { permission: "providers.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const body = await request.json().catch(() => null) as { provider_code?: string } | null;
  const providerCode = body?.provider_code?.trim().toUpperCase() ?? "";
  if (isProviderDisconnected(providerCode)) return NextResponse.json({ ok: false, message: "Kết nối API kho này đã được gỡ." }, { status: 410 });
  const scriptName = SYNC_SCRIPTS[providerCode];
  if (!scriptName) {
    return NextResponse.json({ ok: false, message: "Kho này không hỗ trợ đồng bộ tự động" }, { status: 400 });
  }

  const [syncColumns] = await database()<{ supported: boolean }[]>`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'private' and table_name = 'providers' and column_name = 'last_sync_status'
    ) as supported
  `;
  const supportsSyncStatus = syncColumns?.supported === true;
  const [provider] = await database()<{ id: string; last_sync_status: string; last_synced_at: string | null }[]>`
    select id,
      coalesce(to_jsonb(p)->>'last_sync_status', 'NEVER') as last_sync_status,
      to_jsonb(p)->>'last_synced_at' as last_synced_at
    from private.providers p
    where code = ${providerCode} and is_active = true and archived_at is null
    limit 1
  `;
  if (!provider) return NextResponse.json({ ok: false, message: "Không tìm thấy kho" }, { status: 404 });
  const syncLockMs = providerCode === "ROBOTICVN" ? 180_000 : 120_000;
  if (provider.last_sync_status === "RUNNING" && provider.last_synced_at && Date.now() - new Date(provider.last_synced_at).getTime() < syncLockMs) {
    return NextResponse.json({ ok: true, queued: true, message: "Kho đang được đồng bộ" }, { status: 202 });
  }

  if (supportsSyncStatus) {
    const claimed = await database()`
      update private.providers set last_sync_status = 'RUNNING', last_synced_at = now(),
        last_sync_message = 'Đang đồng bộ', last_sync_stats = '{}'::jsonb, updated_at = now()
      where id = ${provider.id}
        and (last_sync_status <> 'RUNNING' or last_synced_at is null
          or last_synced_at < now() - (${syncLockMs} * interval '1 millisecond'))
      returning id
    `;
    if (!claimed.length) return NextResponse.json({ ok: true, queued: true, message: "Kho đang được đồng bộ" }, { status: 202 });
  }

  await writeAuditLog({
    eventType: "ADMIN_PROVIDER_SYNC_QUEUED", actorType: "ADMIN", actorId: session?.adminId,
    authSessionId: session?.sessionId, outcome: "SUCCESS", entityType: "PROVIDER",
    entityId: provider.id, metadata: { providerCode },
  });

  after(() => startProviderSync({ providerCode, providerId: provider.id, scriptName, supportsSyncStatus }));
  return NextResponse.json({ ok: true, queued: true, message: "Đã bắt đầu đồng bộ kho" }, { status: 202 });
}
