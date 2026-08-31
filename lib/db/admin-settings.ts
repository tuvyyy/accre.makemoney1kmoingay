import "server-only";
import { withDatabaseReadRetry, withTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import type { AdminSettingsInput } from "@/lib/validations/admin-settings";
import type { AppSettings, Setting } from "@/types";

const SETTING_KEYS = [
  "maintenance_mode",
  "maintenance_message",
  "allow_new_orders",
  "allow_order_lookup",
] as const;

function settingsFromRows(rows: Setting[]): AppSettings {
  const read = <T,>(key: string, fallback: T) =>
    (rows.find((row) => row.key === key)?.value ?? fallback) as T;
  return {
    maintenance_mode: read<boolean>("maintenance_mode", false) === true,
    maintenance_message: String(read("maintenance_message", "Shop đang bảo trì. Vui lòng quay lại sau.")),
    allow_new_orders: read<boolean>("allow_new_orders", true) !== false,
    allow_order_lookup: read<boolean>("allow_order_lookup", true) !== false,
  };
}

export function getManagedAdminSettings() {
  return withDatabaseReadRetry((sql) => sql<Setting[]>`
    select key, value, description, updated_at
    from private.settings
    where key = any(${SETTING_KEYS as unknown as string[]})
    order by key
  `).then(settingsFromRows);
}

export async function updateManagedAdminSettings(input: AdminSettingsInput, context: {
  actorId: string;
  authSessionId: string;
  ip?: string | null;
  userAgent?: string | null;
}) {
  return withTransaction(async (tx) => {
    const rows = await tx<Setting[]>`
      select key, value, description, updated_at
      from private.settings
      where key = any(${SETTING_KEYS as unknown as string[]})
      for update
    `;
    const before = settingsFromRows(rows);
    const after: AppSettings = {
      maintenance_mode: input.maintenance_mode,
      maintenance_message: input.maintenance_message,
      allow_new_orders: input.allow_new_orders,
      allow_order_lookup: input.allow_order_lookup,
    };
    const changedFields = SETTING_KEYS.filter((key) => before[key] !== after[key]);

    for (const key of SETTING_KEYS) {
      await tx`
        insert into private.settings (key, value, description)
        values (${key}, ${tx.json(after[key] as never)}, 'Admin-managed shop setting')
        on conflict (key) do update set value = excluded.value, updated_at = now()
      `;
    }

    await writeAuditLog({
      eventType: "ADMIN_SETTINGS_UPDATED",
      actorType: "ADMIN",
      actorId: context.actorId,
      authSessionId: context.authSessionId,
      outcome: "SUCCESS",
      ip: context.ip,
      userAgent: context.userAgent,
      entityType: "SETTING",
      entityId: "shop-runtime",
      metadata: { reason: input.reason, changedFields, before, after },
      sql: tx,
    });

    return { settings: after, changedFields };
  });
}
