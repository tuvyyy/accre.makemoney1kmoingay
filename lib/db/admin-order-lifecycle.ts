import "server-only";

import type { AdminOrderLifecycleData } from "@/lib/admin-order-timeline";
import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";

const emptyLifecycle: AdminOrderLifecycleData = {
  holdCreatedAt: null,
  holdReleasedAt: null,
  holdReleaseReason: null,
  inventoryDeliveredAt: null,
  inventoryReservedAt: null,
  inventoryStatus: null,
  replacementError: null,
  replacementStatus: null,
  supportCaseCode: null,
  supportCaseCreatedAt: null,
  supportCaseRequestKind: null,
  supportCaseResolvedAt: null,
  supportCaseStatus: null,
  supportCaseUpdatedAt: null,
};

type LifecycleRow = {
  hold_created_at: string | null;
  hold_release_reason: string | null;
  hold_released_at: string | null;
  inventory_delivered_at: string | null;
  inventory_reserved_at: string | null;
  inventory_status: string | null;
  replacement_error: string | null;
  replacement_status: string | null;
  support_case_code: string | null;
  support_case_created_at: string | null;
  support_case_request_kind: string | null;
  support_case_resolved_at: string | null;
  support_case_status: string | null;
  support_case_updated_at: string | null;
};

export async function getAdminOrderLifecycle(orderId: string): Promise<AdminOrderLifecycleData> {
  if (!hasDatabaseConfig()) return emptyLifecycle;
  const [row] = await withDatabaseReadRetry((sql) => sql<LifecycleRow[]>`
    with inventory_events as (
      select
        min(created_at) filter (where action = 'INVENTORY_HOLD_CREATED') as hold_created_at,
        max(created_at) filter (where action = 'INVENTORY_HOLD_RELEASED') as hold_released_at,
        (array_agg(note order by created_at desc) filter (where action = 'INVENTORY_HOLD_RELEASED'))[1] as hold_release_reason
      from private.order_events
      where order_id = ${orderId}
    )
    select
      inventory_events.hold_created_at,
      inventory_events.hold_released_at,
      inventory_events.hold_release_reason,
      inventory.status as inventory_status,
      inventory.reserved_at as inventory_reserved_at,
      inventory.delivered_at as inventory_delivered_at,
      support_case.case_code as support_case_code,
      support_case.request_kind as support_case_request_kind,
      support_case.status as support_case_status,
      support_case.created_at as support_case_created_at,
      support_case.updated_at as support_case_updated_at,
      support_case.resolved_at as support_case_resolved_at,
      replacement.status as replacement_status,
      replacement.last_error_safe as replacement_error
    from inventory_events
    left join lateral (
      select status, reserved_at, delivered_at
      from private.product_inventory_items
      where reserved_order_id = ${orderId} or delivered_order_id = ${orderId}
      order by coalesce(delivered_at, reserved_at, created_at) desc, id desc
      limit 1
    ) inventory on true
    left join lateral (
      select id, case_code, request_kind, status, created_at, updated_at, resolved_at
      from private.support_cases
      where order_id = ${orderId}
      order by created_at desc, id desc
      limit 1
    ) support_case on true
    left join lateral (
      select status, last_error_safe
      from private.support_case_replacements
      where case_id = support_case.id
      order by sequence_number desc, created_at desc, id desc
      limit 1
    ) replacement on true
  `);
  if (!row) return emptyLifecycle;
  return {
    holdCreatedAt: row.hold_created_at,
    holdReleasedAt: row.hold_released_at,
    holdReleaseReason: row.hold_release_reason,
    inventoryDeliveredAt: row.inventory_delivered_at,
    inventoryReservedAt: row.inventory_reserved_at,
    inventoryStatus: row.inventory_status,
    replacementError: row.replacement_error,
    replacementStatus: row.replacement_status,
    supportCaseCode: row.support_case_code,
    supportCaseCreatedAt: row.support_case_created_at,
    supportCaseRequestKind: row.support_case_request_kind,
    supportCaseResolvedAt: row.support_case_resolved_at,
    supportCaseStatus: row.support_case_status,
    supportCaseUpdatedAt: row.support_case_updated_at,
  };
}

