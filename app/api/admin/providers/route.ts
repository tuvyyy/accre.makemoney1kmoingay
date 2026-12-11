import { after, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getProviders } from "@/lib/db/providers";
import { database } from "@/lib/database";
import { getProviderBalance, getProviderBalances } from "@/lib/services/provider-balances";
import { getAdminSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";
import {
  claimProviderSyncLock,
  PROVIDER_SYNC_SCRIPTS,
  runProviderSyncScript,
  supportsProviderSyncStatusColumns,
  touchCatalogRevision,
} from "@/lib/services/provider-sync-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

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

export async function POST(request: Request) {
  const authError = await requireAdminApi(request, { permission: "providers.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const body = await request.json().catch(() => null) as { provider_code?: string } | null;
  const providerCode = body?.provider_code?.trim().toUpperCase() ?? "";
  if (isProviderDisconnected(providerCode)) return NextResponse.json({ ok: false, message: "Kết nối API kho này đã được gỡ." }, { status: 410 });
  const scriptName = PROVIDER_SYNC_SCRIPTS[providerCode];
  if (!scriptName) {
    return NextResponse.json({ ok: false, message: "Kho này không hỗ trợ đồng bộ tự động" }, { status: 400 });
  }

  const supportsSyncStatus = await supportsProviderSyncStatusColumns();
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

  const claimed = await claimProviderSyncLock(provider.id, providerCode, supportsSyncStatus);
  if (!claimed) return NextResponse.json({ ok: true, queued: true, message: "Kho đang được đồng bộ" }, { status: 202 });

  await writeAuditLog({
    eventType: "ADMIN_PROVIDER_SYNC_QUEUED", actorType: "ADMIN", actorId: session?.adminId,
    authSessionId: session?.sessionId, outcome: "SUCCESS", entityType: "PROVIDER",
    entityId: provider.id, metadata: { providerCode },
  });

  after(() => runProviderSyncScript({ providerCode, providerId: provider.id, scriptName, supportsSyncStatus }).then(() => undefined));
  return NextResponse.json({ ok: true, queued: true, message: "Đã bắt đầu đồng bộ kho" }, { status: 202 });
}

export async function PATCH(request: Request) {
  const authError = await requireAdminApi(request, { permission: "providers.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const body = await request.json().catch(() => null) as { action?: string; provider_code?: string } | null;
  const providerCode = body?.provider_code?.trim().toUpperCase() ?? "";
  if (isProviderDisconnected(providerCode)) {
    return NextResponse.json({ ok: false, message: "Kết nối API kho này đã được gỡ." }, { status: 410 });
  }
  if (!providerCode || !/^[A-Z0-9_-]{1,64}$/.test(providerCode)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  if (body?.action !== "reset_health") {
    return NextResponse.json({ ok: false, message: "Thao tác không được hỗ trợ" }, { status: 400 });
  }

  const [updated] = await database()<{ id: string }[]>`
    update private.providers
    set health_status = 'OK',
      consecutive_failures = 0,
      circuit_open_until = null,
      updated_at = now()
    where code = ${providerCode}
      and archived_at is null
    returning id
  `;
  if (!updated) {
    return NextResponse.json({ ok: false, message: "Không tìm thấy kho" }, { status: 404 });
  }

  await Promise.all([
    touchCatalogRevision(providerCode),
    writeAuditLog({
      eventType: "ADMIN_PROVIDER_HEALTH_RESET",
      actorType: "ADMIN",
      actorId: session?.adminId,
      authSessionId: session?.sessionId,
      outcome: "SUCCESS",
      entityType: "PROVIDER",
      entityId: updated.id,
      metadata: { providerCode },
    }),
  ]);

  return NextResponse.json({ ok: true, message: `Đã reset trạng thái kết nối của ${providerCode}` });
}
