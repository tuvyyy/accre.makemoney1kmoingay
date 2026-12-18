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
      and not exists (select 1 from private.settings s where s.key = 'stock_pause_' || providers.code
                      and (s.value->>'until')::timestamptz > now())
      and (
        last_sync_status <> 'RUNNING'
        or last_synced_at is null
        or last_synced_at < now() - (${syncLockMs} * interval '1 millisecond')
      )
    returning id
  `;
  return claimed.length > 0;
}

// Cron checks every minute. Stagger overdue suppliers so their child processes
// don't all open database connections on the same tick.
export async function claimDueProviderSyncs(codes: string[], force: boolean) {
  if (codes.includes("NASTELE")) await ensureConfiguredNastele();
  return database()<{ id: string; code: string }[]>`
    with due as (
      select id from private.providers
      where code = any(${codes}::text[]) and is_active and archived_at is null
        and not exists (select 1 from private.settings s where s.key = 'stock_pause_' || providers.code
                        and (s.value->>'until')::timestamptz > now())
        and (
          last_synced_at is null
          or (last_sync_status = 'RUNNING' and last_synced_at <= now() -
              case when code = 'ROBOTICVN' then interval '3 minutes' else interval '2 minutes' end)
          or (last_sync_status <> 'RUNNING' and (${force}::boolean or last_synced_at <= now() - interval '15 minutes'))
        )
      order by last_synced_at asc nulls first, code
      limit 1 for update skip locked
    )
    update private.providers p
    set last_sync_status = 'RUNNING', last_synced_at = now(),
        last_sync_message = 'Đang đồng bộ', last_sync_stats = '{}'::jsonb, updated_at = now()
    from due where p.id = due.id
    returning p.id, p.code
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
    const startedAt = Date.now();
    function launch(attempt: number) {
      execFile(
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
              await updateSyncStatus(providerId, supportsSyncStatus, "SUCCESS", message, { products_synced: synced });
              await touchCatalogRevision(providerCode);
              await writeAuditLog({
                eventType: "PROVIDER_SYNC_SUCCESS",
                actorType: "SYSTEM",
                outcome: "SUCCESS",
                entityType: "PROVIDER",
                entityId: providerId,
                metadata: { providerCode, productsSynced: synced },
              });
              resolve({ ok: true, productsSynced: synced, message });
              return;
            }

            const detail = stderr.trim() || error.message;
            const saturated = /Database error 53300|too many connections for role|remaining connection slots are reserved|too many clients already/i.test(detail);
            // Wait past the 5s idle timeout. Only retry early connection failures,
            // up to three times, so the 150s RoboticVN script fits the 180s worker.
            if (saturated && attempt < 3 && Date.now() - startedAt < 16_000) {
              setTimeout(() => launch(attempt + 1), 6_000);
              return;
            }
            const safeMessage = saturated ? "Hết kết nối cơ sở dữ liệu khi đồng bộ kho"
              : detail.replace(/[\r\n]+/g, " ").slice(0, 240) || "Đồng bộ thất bại";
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
      ).unref();
    }
    launch(0);
  });
}

// The stock poll saw packages added or removed upstream. Run the full catalog
// sync for those suppliers now, at most once a minute each, instead of waiting
// for the 15-minute schedule.
export async function claimCatalogRefresh(codes: string[]) {
  if (!codes.length) return [];
  return database()<{ id: string; code: string }[]>`
    update private.providers p
    set last_sync_status = 'RUNNING', last_synced_at = now(),
        last_sync_message = 'Đang đồng bộ', last_sync_stats = '{}'::jsonb, updated_at = now()
    where p.code = any(${codes}::text[]) and p.is_active and p.archived_at is null
      and p.last_sync_status is distinct from 'RUNNING'
      and (p.last_synced_at is null or p.last_synced_at <= now() - interval '1 minute')
      and not exists (select 1 from private.settings s where s.key = 'stock_pause_' || p.code
                      and (s.value->>'until')::timestamptz > now())
    returning p.id, p.code
  `;
}
