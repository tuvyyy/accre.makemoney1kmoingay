import "server-only";

import { database, withTransaction } from "@/lib/database";
import { insertSupportCase, insertSupportCaseEvent } from "@/lib/db/support-cases";
import { parseDeliveryContent } from "@/lib/delivery-content";
import { maskInventoryAccount, parseInventoryImport } from "@/lib/inventory/import-parser";
import {
  inventoryEnableTransition,
  isInventoryItemCorrectable,
  isInventoryItemHardDeletable,
} from "@/lib/inventory/policy";
import { writeAuditLog } from "@/lib/security/audit";
import { decryptDeliveryData, encryptDeliveryData } from "@/lib/security/crypto";
import { generateSupportCaseCode } from "@/lib/services/support-case-service";
import { refreshLocalInventoryTelegramStock } from "@/lib/services/telegram-stock-service";
import type {
  InventoryImportResult,
  InventoryItemStatus,
  ProductInventoryItem,
  ProductInventoryItemDetail,
  ProductInventoryReveal,
  ProductInventoryStats,
  Order,
  OrderFulfillmentRecord,
  SupportCase,
} from "@/types";

const MAX_IMPORT_LINES = 500;
const INVENTORY_STATUSES = new Set<InventoryItemStatus>([
  "AVAILABLE", "RESERVED", "DELIVERED", "DISABLED",
]);

type InventoryAdminContext = {
  adminId?: string | null;
  authSessionId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
};

type InventoryCipherRow = {
  id: string;
  shop_product_id: string;
  status: InventoryItemStatus;
  display_hint: string | null;
  reserved_order_id: string | null;
  delivered_order_id: string | null;
  reserved_replacement_id: string | null;
  delivered_replacement_id: string | null;
  delivery_ciphertext: Buffer;
  delivery_iv: Buffer;
  delivery_auth_tag: Buffer;
  delivery_key_version: number;
};

function emptyStats(): ProductInventoryStats {
  return { available: 0, reserved: 0, delivered: 0, disabled: 0, total: 0 };
}

function normalizedSearch(value?: string | null) {
  return (value ?? "").trim().toLocaleLowerCase("vi-VN").slice(0, 120);
}

function normalizedStatus(value?: string | null): InventoryItemStatus | null {
  return value && INVENTORY_STATUSES.has(value as InventoryItemStatus)
    ? value as InventoryItemStatus
    : null;
}

function parseSingleCredential(content: string) {
  const parsed = parseInventoryImport(content);
  if (parsed.length !== 1 || !parsed[0]?.ok) {
    const message = parsed.find((item) => !item.ok)?.message ?? "Mỗi lần chỉ sửa một tài khoản";
    throw new Error(`INVENTORY_CREDENTIAL_INVALID:${message}`);
  }
  return parsed[0].credential;
}

function auditContext(context: InventoryAdminContext) {
  return {
    actorId: context.adminId,
    authSessionId: context.authSessionId,
    ip: context.ip,
    userAgent: context.userAgent,
  };
}

export async function getProductInventoryPage(input: {
  shopProductId: string;
  page?: number;
  pageSize?: number;
  search?: string | null;
  status?: string | null;
}) {
  const page = Math.max(1, Math.trunc(input.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(input.pageSize ?? 30)));
  const offset = (page - 1) * pageSize;
  const search = normalizedSearch(input.search);
  const searchPattern = `%${search}%`;
  const status = normalizedStatus(input.status);
  const sql = database();
  const [result] = await sql<Array<{
    items: ProductInventoryItem[] | null;
    stats: ProductInventoryStats | null;
    total: number;
  }>>`
    with base as (
      select inventory.*,
        coalesce(inventory.delivered_order_id, inventory.reserved_order_id, replacement.order_id) as linked_order_id,
        order_row.order_code as linked_order_code,
        order_row.status::text as linked_order_status,
        replacement.sequence_number as replacement_sequence,
        fulfillment.id as fulfillment_record_id,
        support_case.case_code as support_case_code,
        coalesce(replaced.is_replaced, false) as is_replaced
      from private.product_inventory_items inventory
      left join private.support_case_replacements replacement
        on replacement.id = coalesce(inventory.delivered_replacement_id, inventory.reserved_replacement_id)
      left join private.orders order_row
        on order_row.id = coalesce(inventory.delivered_order_id, inventory.reserved_order_id, replacement.order_id)
      left join lateral (
        select record.id
        from private.order_fulfillment_records record
        where record.order_id = order_row.id
          and (
            (replacement.fulfillment_record_id is not null and record.id = replacement.fulfillment_record_id)
            or (replacement.id is null and record.record_type = 'ORIGINAL')
          )
        order by record.delivered_at desc, record.created_at desc, record.id desc
        limit 1
      ) fulfillment on true
      left join lateral (
        select support.case_code
        from private.support_cases support
        where support.order_id = order_row.id
          and (fulfillment.id is null or support.target_fulfillment_record_id = fulfillment.id)
        order by support.created_at desc, support.id desc
        limit 1
      ) support_case on true
      left join lateral (
        select true as is_replaced
        from private.support_case_replacements later
        where later.replacement_of_fulfillment_record_id = fulfillment.id
          and later.status = 'SUCCESS'
        limit 1
      ) replaced on true
      where inventory.shop_product_id = ${input.shopProductId}
    ), scoped as (
      select * from base
      where (${status}::text is null or status = ${status})
        and (${search} = '' or lower(coalesce(display_hint, '')) like ${searchPattern})
    ), paged as (
      select id, shop_product_id, status, display_hint,
        reserved_order_id, reserved_at, delivered_order_id, delivered_at,
        reserved_replacement_id, delivered_replacement_id,
        linked_order_id, linked_order_code, linked_order_status,
        fulfillment_record_id, support_case_code, replacement_sequence, is_replaced,
        created_at, updated_at
      from scoped
      order by
        case status when 'AVAILABLE' then 1 when 'RESERVED' then 2
          when 'DISABLED' then 3 else 4 end,
        created_at desc, id
      limit ${pageSize} offset ${offset}
    )
    select
      coalesce((select jsonb_agg(to_jsonb(paged)) from paged), '[]'::jsonb) as items,
      (select count(*)::int from scoped) as total,
      (select jsonb_build_object(
        'available', count(*) filter (where status = 'AVAILABLE')::int,
        'reserved', count(*) filter (where status = 'RESERVED')::int,
        'delivered', count(*) filter (where status = 'DELIVERED')::int,
        'disabled', count(*) filter (where status = 'DISABLED')::int,
        'total', count(*)::int
      ) from base) as stats
  `;
  return {
    items: result?.items ?? [], page, pageSize,
    stats: result?.stats ?? emptyStats(), total: Number(result?.total ?? 0),
  };
}

export async function getProductInventoryItemDetail(input: {
  shopProductId: string;
  inventoryItemId: string;
}): Promise<ProductInventoryItemDetail | null> {
  const [item] = await database()<ProductInventoryItemDetail[]>`
    select inventory.id, inventory.shop_product_id, inventory.status, inventory.display_hint,
      inventory.reserved_order_id, inventory.reserved_at,
      inventory.delivered_order_id, inventory.delivered_at,
      inventory.reserved_replacement_id, inventory.delivered_replacement_id,
      coalesce(inventory.delivered_order_id, inventory.reserved_order_id, replacement.order_id) as linked_order_id,
      order_row.order_code as linked_order_code, order_row.status::text as linked_order_status,
      coalesce(replacement.fulfillment_record_id, original_record.id) as fulfillment_record_id,
      replacement.sequence_number as replacement_sequence,
      support_case.case_code as support_case_code,
      exists (
        select 1 from private.support_case_replacements later
        where later.replacement_of_fulfillment_record_id = coalesce(replacement.fulfillment_record_id, original_record.id)
          and later.status = 'SUCCESS'
      ) as is_replaced,
      product.name as product_name, inventory.created_at, inventory.updated_at
    from private.product_inventory_items inventory
    join public.shop_products product on product.id = inventory.shop_product_id
    left join private.support_case_replacements replacement
      on replacement.id = coalesce(inventory.delivered_replacement_id, inventory.reserved_replacement_id)
    left join private.orders order_row
      on order_row.id = coalesce(inventory.delivered_order_id, inventory.reserved_order_id, replacement.order_id)
    left join lateral (
      select id from private.order_fulfillment_records
      where order_id = order_row.id and record_type = 'ORIGINAL'
      order by delivered_at desc, id desc limit 1
    ) original_record on true
    left join lateral (
      select case_code from private.support_cases
      where order_id = order_row.id
        and target_fulfillment_record_id = coalesce(replacement.fulfillment_record_id, original_record.id)
      order by created_at desc, id desc limit 1
    ) support_case on true
    where inventory.id = ${input.inventoryItemId}
      and inventory.shop_product_id = ${input.shopProductId}
    limit 1
  `;
  return item ?? null;
}

export async function importProductInventory(input: {
  shopProductId: string;
  content: string;
} & InventoryAdminContext): Promise<InventoryImportResult> {
  const parsed = parseInventoryImport(input.content);
  if (parsed.length > MAX_IMPORT_LINES) {
    return { imported: 0, errors: [{ line: 0, message: `Mỗi lần chỉ được nhập tối đa ${MAX_IMPORT_LINES} dòng` }] };
  }
  const errors = parsed
    .filter((item): item is Extract<typeof item, { ok: false }> => !item.ok)
    .map(({ line, message }) => ({ line, message }));
  const valid = parsed.filter((item): item is Extract<typeof item, { ok: true }> => item.ok);
  if (valid.length === 0) return { imported: 0, errors };
  const encrypted = valid.map((item) => ({
    displayHint: maskInventoryAccount(item.credential.account),
    value: encryptDeliveryData({ type: "ACCOUNT_INVENTORY", content: item.credential.content }),
  }));

  const imported = await withTransaction(async (tx) => {
    const [product] = await tx<{ id: string; fulfillment_mode: string | null }[]>`
      select id, fulfillment_mode from public.shop_products
      where id = ${input.shopProductId} for update
    `;
    if (!product) throw new Error("PRODUCT_NOT_FOUND");
    if (product.fulfillment_mode !== "LOCAL_INVENTORY") throw new Error("LOCAL_INVENTORY_MODE_REQUIRED");
    await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
    for (const item of encrypted) {
      const [created] = await tx<{ id: string }[]>`
        insert into private.product_inventory_items (
          shop_product_id, status, delivery_ciphertext, delivery_iv,
          delivery_auth_tag, delivery_key_version, display_hint
        ) values (
          ${input.shopProductId}, 'AVAILABLE', ${item.value.ciphertext}, ${item.value.iv},
          ${item.value.authTag}, ${item.value.keyVersion}, ${item.displayHint}
        ) returning id
      `;
      await writeAuditLog({
        eventType: "INVENTORY_ITEM_IMPORTED", actorType: "ADMIN", ...auditContext(input),
        outcome: "SUCCESS", entityType: "INVENTORY_ITEM", entityId: created.id,
        metadata: { inventoryItemId: created.id, shopProductId: input.shopProductId }, sql: tx,
      });
    }
    await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
    return encrypted.length;
  });
  return { imported, errors };
}

export async function updateProductInventoryItem(input: {
  shopProductId: string;
  inventoryItemId: string;
  content: string;
} & InventoryAdminContext) {
  const credential = parseSingleCredential(input.content);
  const encrypted = encryptDeliveryData({ type: "ACCOUNT_INVENTORY", content: credential.content });
  const displayHint = maskInventoryAccount(credential.account);
  return withTransaction(async (tx) => {
    const [locked] = await tx<InventoryCipherRow[]>`
      select * from private.product_inventory_items
      where id = ${input.inventoryItemId} and shop_product_id = ${input.shopProductId}
      for update
    `;
    if (!locked) throw new Error("INVENTORY_ITEM_NOT_FOUND");
    if (!isInventoryItemCorrectable(locked.status)) {
      throw new Error("INVENTORY_ITEM_IMMUTABLE");
    }
    const [updated] = await tx<{ id: string; status: InventoryItemStatus; display_hint: string | null }[]>`
      update private.product_inventory_items set
        delivery_ciphertext = ${encrypted.ciphertext}, delivery_iv = ${encrypted.iv},
        delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion},
        display_hint = ${displayHint}
      where id = ${locked.id} and status = ${locked.status}
      returning id, status, display_hint
    `;
    if (!updated) throw new Error("INVENTORY_ITEM_CHANGED");
    await writeAuditLog({
      eventType: "INVENTORY_ITEM_UPDATED", actorType: "ADMIN", ...auditContext(input),
      outcome: "SUCCESS", entityType: "INVENTORY_ITEM", entityId: updated.id,
      metadata: { inventoryItemId: updated.id, shopProductId: input.shopProductId, status: updated.status },
      sql: tx,
    });
    return updated;
  });
}

export async function setProductInventoryItemEnabled(input: {
  shopProductId: string;
  inventoryItemId: string;
  enabled: boolean;
} & InventoryAdminContext) {
  const fromStatus: InventoryItemStatus = input.enabled ? "DISABLED" : "AVAILABLE";
  return withTransaction(async (tx) => {
    const [locked] = await tx<Pick<InventoryCipherRow, "id" | "status">[]>`
      select id, status from private.product_inventory_items
      where id = ${input.inventoryItemId} and shop_product_id = ${input.shopProductId}
      for update
    `;
    if (!locked) throw new Error("INVENTORY_ITEM_NOT_FOUND");
    await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
    const toStatus = inventoryEnableTransition(locked.status, input.enabled);
    if (!toStatus) {
      throw new Error(input.enabled ? "DISABLED_INVENTORY_ITEM_REQUIRED" : "AVAILABLE_INVENTORY_ITEM_REQUIRED");
    }
    const [item] = await tx<{ id: string }[]>`
      update private.product_inventory_items set status = ${toStatus}
      where id = ${locked.id} and status = ${fromStatus}
        and reserved_order_id is null and delivered_order_id is null
        and reserved_replacement_id is null and delivered_replacement_id is null
      returning id
    `;
    if (!item) throw new Error("INVENTORY_ITEM_CHANGED");
    await writeAuditLog({
      eventType: input.enabled ? "INVENTORY_ITEM_ENABLED" : "INVENTORY_ITEM_DISABLED",
      actorType: "ADMIN", ...auditContext(input), outcome: "SUCCESS",
      entityType: "INVENTORY_ITEM", entityId: item.id,
      metadata: { inventoryItemId: item.id, shopProductId: input.shopProductId }, sql: tx,
    });
    await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
    return item;
  });
}

export async function deleteProductInventoryItem(input: {
  shopProductId: string;
  inventoryItemId: string;
} & InventoryAdminContext) {
  return withTransaction(async (tx) => {
    const [item] = await tx<InventoryCipherRow[]>`
      select * from private.product_inventory_items
      where id = ${input.inventoryItemId} and shop_product_id = ${input.shopProductId}
      for update
    `;
    if (!item) throw new Error("INVENTORY_ITEM_NOT_FOUND");
    await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
    if (!isInventoryItemHardDeletable(item.status)) {
      throw new Error("INVENTORY_ITEM_DELETE_FORBIDDEN");
    }
    if (item.reserved_order_id || item.delivered_order_id || item.reserved_replacement_id || item.delivered_replacement_id) {
      throw new Error("INVENTORY_ITEM_REFERENCED");
    }
    const [reference] = await tx<{ referenced: boolean }[]>`
      select true as referenced where exists (
        select 1 from private.support_case_replacements where inventory_item_id = ${item.id}
      ) or exists (
        select 1 from private.order_fulfillment_records where metadata ->> 'inventoryItemId' = ${item.id}
      )
    `;
    if (reference?.referenced) throw new Error("INVENTORY_ITEM_REFERENCED");
    const [deleted] = await tx<{ id: string }[]>`
      delete from private.product_inventory_items
      where id = ${item.id} and status = ${item.status} returning id
    `;
    if (!deleted) throw new Error("INVENTORY_ITEM_CHANGED");
    await writeAuditLog({
      eventType: "INVENTORY_ITEM_DELETED", actorType: "ADMIN", ...auditContext(input),
      outcome: "SUCCESS", entityType: "INVENTORY_ITEM", entityId: item.id,
      metadata: { inventoryItemId: item.id, shopProductId: input.shopProductId, previousStatus: item.status },
      sql: tx,
    });
    await refreshLocalInventoryTelegramStock(tx, input.shopProductId);
    return deleted;
  });
}

export async function revealProductInventoryItem(input: {
  shopProductId: string;
  inventoryItemId: string;
} & InventoryAdminContext): Promise<ProductInventoryReveal> {
  const [item] = await database()<InventoryCipherRow[]>`
    select id, shop_product_id, status, display_hint,
      reserved_order_id, delivered_order_id, reserved_replacement_id, delivered_replacement_id,
      delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version
    from private.product_inventory_items
    where id = ${input.inventoryItemId} and shop_product_id = ${input.shopProductId}
    limit 1
  `;
  if (!item) throw new Error("INVENTORY_ITEM_NOT_FOUND");
  const payload = decryptDeliveryData({
    ciphertext: item.delivery_ciphertext, iv: item.delivery_iv,
    authTag: item.delivery_auth_tag, keyVersion: item.delivery_key_version,
  });
  const content = typeof payload.content === "string" ? payload.content : "";
  if (!content) throw new Error("INVENTORY_DELIVERY_INVALID");
  const fields = parseDeliveryContent(content);
  await writeAuditLog({
    eventType: "INVENTORY_ITEM_REVEALED", actorType: "ADMIN", ...auditContext(input),
    outcome: "SUCCESS", entityType: "INVENTORY_ITEM", entityId: item.id,
    metadata: { inventoryItemId: item.id, shopProductId: input.shopProductId, status: item.status },
  });
  return { account: fields.account, password: fields.password, twoFactor: fields.twoFactor };
}

export async function createAdminInventoryIssue(input: {
  shopProductId: string;
  inventoryItemId: string;
  issueType: "CREDENTIAL_INVALID" | "WRONG_DELIVERY";
  reason: string;
} & InventoryAdminContext) {
  const reason = input.reason.trim().slice(0, 1_000);
  if (reason.length < 3) throw new Error("INVENTORY_ISSUE_REASON_REQUIRED");
  return withTransaction(async (tx) => {
    const [item] = await tx<InventoryCipherRow[]>`
      select * from private.product_inventory_items
      where id = ${input.inventoryItemId} and shop_product_id = ${input.shopProductId}
      for update
    `;
    if (!item) throw new Error("INVENTORY_ITEM_NOT_FOUND");
    if (item.status !== "DELIVERED") throw new Error("DELIVERED_INVENTORY_ITEM_REQUIRED");

    const [replacement] = item.delivered_replacement_id
      ? await tx<Array<{ order_id: string; fulfillment_record_id: string | null }>>`
          select order_id, fulfillment_record_id from private.support_case_replacements
          where id = ${item.delivered_replacement_id}
        `
      : [];
    const orderId = item.delivered_order_id ?? replacement?.order_id ?? null;
    if (!orderId) throw new Error("INVENTORY_ITEM_ORDER_MISSING");
    const [order] = await tx<Order[]>`select * from private.orders where id = ${orderId} for update`;
    if (!order || order.status !== "DA_GIAO_HANG") throw new Error("ORDER_NOT_DELIVERED");
    const [fulfillment] = replacement?.fulfillment_record_id
      ? await tx<OrderFulfillmentRecord[]>`
          select * from private.order_fulfillment_records
          where id = ${replacement.fulfillment_record_id} and order_id = ${order.id}
        `
      : await tx<OrderFulfillmentRecord[]>`
          select * from private.order_fulfillment_records
          where order_id = ${order.id} and record_type = 'ORIGINAL'
          order by delivered_at desc, created_at desc, id desc limit 1
        `;
    if (!fulfillment) throw new Error("TARGET_FULFILLMENT_MISSING");

    const [existing] = await tx<SupportCase[]>`
      select * from private.support_cases
      where order_id = ${order.id} and target_fulfillment_record_id = ${fulfillment.id}
        and status in ('NEW', 'IN_REVIEW', 'WAITING_PROVIDER', 'WAITING_CUSTOMER')
      order by created_at desc limit 1
    `;
    if (existing) return { supportCase: existing, duplicate: true };

    let supportCase: SupportCase | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      supportCase = await insertSupportCase(tx, {
        caseCode: generateSupportCaseCode(), order, fulfillment,
        requestKind: "WARRANTY", issueType: input.issueType,
        subject: input.issueType === "WRONG_DELIVERY" ? "Giao nhầm sản phẩm" : "Sản phẩm đã giao bị lỗi",
        description: reason, eligibility: "MANUAL_REVIEW",
      });
      if (supportCase) break;
    }
    if (!supportCase) throw new Error("CASE_CREATE_FAILED");
    await tx`
      update private.support_cases
      set status = 'IN_REVIEW', admin_last_action_at = now()
      where id = ${supportCase.id}
    `;
    supportCase = { ...supportCase, status: "IN_REVIEW" };
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id, eventType: "CASE_CREATED", actorType: "ADMIN",
      actorId: input.adminId, visibility: "CUSTOMER",
      message: "Shop đã ghi nhận vấn đề với sản phẩm đã giao.",
      metadata: { issueType: input.issueType },
    });
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id, eventType: "ADMIN_ACCEPTED", actorType: "ADMIN",
      actorId: input.adminId, visibility: "CUSTOMER",
      message: "Yêu cầu đang được shop kiểm tra.",
      metadata: { inventoryItemId: item.id },
    });
    await writeAuditLog({
      eventType: "INVENTORY_ITEM_ISSUE_REPORTED", actorType: "ADMIN", ...auditContext(input),
      orderId: order.id, outcome: "SUCCESS", entityType: "SUPPORT_CASE", entityId: supportCase.id,
      metadata: {
        inventoryItemId: item.id, shopProductId: input.shopProductId,
        caseCode: supportCase.case_code, issueType: input.issueType,
      },
      sql: tx,
    });
    return { supportCase, duplicate: false };
  });
}

export const disableProductInventoryItem = (input: {
  shopProductId: string;
  inventoryItemId: string;
} & InventoryAdminContext) => setProductInventoryItemEnabled({ ...input, enabled: false });
