import "server-only";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { database } from "@/lib/database";
import { env } from "@/lib/env";
import { ensureConfiguredNastele } from "@/lib/product-providers/configured-nastele";
import { writeAuditLog } from "@/lib/security/audit";

const SYNC_TIMEOUT_MS = 25_000;

export const PROVIDER_SYNC_SCRIPTS: Record<string, string> = {
  CANBOSO: "sync-canboso.mjs",
  SUNNYCAPCUT: "sync-sunnycapcut.mjs",
  ROBOTICVN: "sync-roboticvn.mjs",
  NASTELE: "sync-nastele.mjs",
};

export function isProviderSyncConfigured(providerCode: string) {
  const code = providerCode.trim().toUpperCase();
  if (code === "CANBOSO") return Boolean(env.canbosoApiKey);
  if (code === "SUNNYCAPCUT") return Boolean(env.sunnycapcutApiKey);
  if (code === "NASTELE") return Boolean(env.nasteleApiKey);
  if (code === "ROBOTICVN") return Boolean(env.roboticvnApiKey);
  return false;
}

export async function supportsProviderSyncStatusColumns() {
  const [row] = await database()<{ supported: boolean }[]>`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'private' and table_name = 'providers' and column_name = 'last_sync_status'
    ) as supported
  `;
  return row?.supported === true;
}

export async function touchCatalogRevision(providerCode: string) {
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

async function updateSyncStatus(
  providerId: string,
  supportsSyncStatus: boolean,
  status: "SUCCESS" | "FAILED",
  message: string,
  stats?: { errors: number } | { products_synced: number },
) {
  if (!supportsSyncStatus) return;

  if (status === "SUCCESS") {
    // Preserve rich last_sync_stats written by finalizeProviderCatalog when present.
    await database()`
      update private.providers
      set last_sync_status = 'SUCCESS',
        last_synced_at = now(),
        last_sync_message = ${message},
        last_sync_stats = case
          when coalesce(last_sync_stats, '{}'::jsonb) = '{}'::jsonb
            then ${database().json(stats ?? {})}
          else last_sync_stats
        end,
        updated_at = now()
      where id = ${providerId}
    `;
    return;
  }

  await database()`
    update private.providers
    set last_sync_status = 'FAILED',
      last_synced_at = now(),
      last_sync_message = ${message},
      last_sync_stats = ${database().json(stats ?? { errors: 1 })},
      updated_at = now()
    where id = ${providerId}
  `;
}

export async function claimProviderSyncLock(providerId: string, providerCode: string, supportsSyncStatus: boolean) {
  if (!supportsSyncStatus) return true;
  const syncLockMs = providerCode === "ROBOTICVN" ? 180_000 : 120_000;
  const claimed = await database()`
    update private.providers
    set last_sync_status = 'RUNNING',
      last_synced_at = now(),
      last_sync_message = 'Đang đồng bộ',
      last_sync_stats = '{}'::jsonb,
      updated_at = now()
    where id = ${providerId} and code = ${providerCode} and is_active and archived_at is null
      and (
        last_sync_status <> 'RUNNING'
        or last_synced_at is null
        or last_synced_at < now() - (${syncLockMs} * interval '1 millisecond')
      )
    returning id
  `;
  return claimed.length > 0;
}

// Check freshness and claim all eligible rows in a single statement. A second
// scheduler or an admin click must see the same RUNNING lock, even on retries.
export async function claimDueProviderSyncs(codes: string[], force: boolean) {
  if (codes.includes("NASTELE")) await ensureConfiguredNastele();
  return database()<{ id: string; code: string }[]>`
    update private.providers
    set last_sync_status = 'RUNNING', last_synced_at = now(),
        last_sync_message = 'Đang đồng bộ', last_sync_stats = '{}'::jsonb, updated_at = now()
    where code = any(${codes}::text[]) and is_active and archived_at is null
      and (
        last_synced_at is null
        or (last_sync_status = 'RUNNING' and last_synced_at <= now() -
            case when code = 'ROBOTICVN' then interval '3 minutes' else interval '2 minutes' end)
        or (last_sync_status <> 'RUNNING' and (${force}::boolean or last_synced_at <= now() - interval '15 minutes'))
      )
    returning id, code
  `;
}

export function runProviderSyncScript({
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
  return new Promise<{ ok: boolean; productsSynced: number; message: string }>((resolve) => {
    const scriptPath = path.join(process.cwd(), "scripts", scriptName);
    const child = execFile(
      process.execPath,
      [scriptPath],
      {
        cwd: process.cwd(),
        env: process.env,
        maxBuffer: 256 * 1024,
        timeout: providerCode === "ROBOTICVN" ? 150_000 : SYNC_TIMEOUT_MS,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        void (async () => {
          if (!error) {
            const synced = Number(stdout.match(/Synced\s+(\d+)/i)?.[1] ?? 0);
            const message = `Đã đồng bộ ${synced} sản phẩm`;
            await Promise.all([
              updateSyncStatus(providerId, supportsSyncStatus, "SUCCESS", message, { products_synced: synced }),
              touchCatalogRevision(providerCode),
              writeAuditLog({
                eventType: "PROVIDER_SYNC_SUCCESS",
                actorType: "SYSTEM",
                outcome: "SUCCESS",
                entityType: "PROVIDER",
                entityId: providerId,
                metadata: { providerCode, productsSynced: synced },
              }),
            ]);
            resolve({ ok: true, productsSynced: synced, message });
            return;
          }

          const detail = stderr.trim() || error.message;
          const safeMessage = detail.replace(/[\r\n]+/g, " ").slice(0, 240) || "Đồng bộ thất bại";
          await updateSyncStatus(providerId, supportsSyncStatus, "FAILED", safeMessage, { errors: 1 });
          await writeAuditLog({
            eventType: "PROVIDER_API_ERROR",
            actorType: "SYSTEM",
            outcome: "FAILURE",
            entityType: "PROVIDER",
            entityId: providerId,
            metadata: {
              providerCode,
              operation: "SYNC",
              errorCode: (error as NodeJS.ErrnoException).code ?? "SYNC_FAILED",
            },
          });
          resolve({ ok: false, productsSynced: 0, message: safeMessage });
        })().catch((syncError) => {
          console.error("Could not finalize provider sync", syncError);
          resolve({ ok: false, productsSynced: 0, message: "Không thể hoàn tất đồng bộ" });
        });
      },
    );

    child.unref();
  });
}
