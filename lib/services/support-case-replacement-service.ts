import "server-only";

import { database, withTransaction, type DatabaseTransaction } from "@/lib/database";
import { enqueueTelegramOrderReplacementNotification } from "@/lib/db/telegram-notifications";
import { refreshLocalInventoryTelegramStock } from "@/lib/services/telegram-stock-service";
import { insertSupportCaseEvent } from "@/lib/db/support-cases";
import { getProductProviderAdapter } from "@/lib/product-providers";
import { writeAuditLog } from "@/lib/security/audit";
import { decryptDeliveryData, encryptDeliveryData } from "@/lib/security/crypto";
import type {
  InventoryReplacementSelectionStrategy,
  LocalInventoryReplacementOptions,
  Order,
  OrderFulfillmentRecord,
  SupportCase,
  SupportCaseReplacement,
} from "@/types";

type ReplacementAdmin = {
  actorId: string;
  authSessionId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
};

type ReplacementExecutionContext = {
  replacement: SupportCaseReplacement;
  support_case: SupportCase;
  order: Order;
};

type InventoryCipherRow = {
  id: string;
  shop_product_id: string;
  display_hint: string | null;
  status: "AVAILABLE" | "RESERVED" | "DELIVERED" | "DISABLED";
  delivery_ciphertext: Buffer;
  delivery_iv: Buffer;
  delivery_auth_tag: Buffer;
  delivery_key_version: number;
  created_at: string;
};

type EncryptedDelivery = ReturnType<typeof encryptDeliveryData>;

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : "Provider result is unknown";
  return message
    .replace(/[\r\n]+/g, " ")
    .replace(/\b(Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/\b(api[_-]?key|token|secret|authorization|cookie)\b\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/([?&](?:api[_-]?key|token|secret|authorization)=)[^&#\s]+/gi, "$1[REDACTED]")
    .slice(0, 240);
}

function normalizeReason(reason: string) {
  const normalized = reason.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length > 240) throw new Error("REPLACEMENT_REASON_INVALID");
  return normalized;
}

async function lockReplacementContext(tx: DatabaseTransaction, caseCode: string) {
  await tx`select pg_advisory_xact_lock(hashtextextended(${caseCode}, 0))`;
  const [supportCase] = await tx<SupportCase[]>`
    select * from private.support_cases where case_code = ${caseCode} for update
  `;
  if (!supportCase) throw new Error("CASE_NOT_FOUND");
  if (!["IN_REVIEW", "WAITING_PROVIDER"].includes(supportCase.status)) {
    throw new Error("CASE_NOT_REPLACEABLE");
  }
  if (!supportCase.target_fulfillment_record_id) throw new Error("TARGET_FULFILLMENT_MISSING");

  const [order] = await tx<Order[]>`
    select * from private.orders where id = ${supportCase.order_id} for update
  `;
  if (!order || order.status !== 'DA_GIAO_HANG') throw new Error("ORDER_NOT_DELIVERED");
  const [target] = await tx<OrderFulfillmentRecord[]>`
    select * from private.order_fulfillment_records
    where id = ${supportCase.target_fulfillment_record_id} and order_id = ${order.id}
    for update
  `;
  if (!target) throw new Error("TARGET_FULFILLMENT_MISSING");
  return { supportCase, order, target };
}

async function nextReplacementSequence(tx: DatabaseTransaction, caseId: string) {
  const [sequence] = await tx<Array<{ next: number }>>`
    select coalesce(max(sequence_number), 0)::int + 1 as next
    from private.support_case_replacements where case_id = ${caseId}
  `;
  return Number(sequence?.next ?? 1);
}

async function completeSupportCaseReplacement(
  tx: DatabaseTransaction,
  input: {
    replacement: SupportCaseReplacement;
    supportCase: SupportCase;
    order: Order;
    encrypted: EncryptedDelivery;
    providerOrderId?: string | null;
    inventoryItemId?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  const { replacement, supportCase, order, encrypted } = input;
  if (!["IN_REVIEW", "WAITING_PROVIDER"].includes(supportCase.status)) {
    throw new Error("CASE_CHANGED_BEFORE_REPLACEMENT_COMMIT");
  }
  if (order.status !== "DA_GIAO_HANG") throw new Error("ORDER_CHANGED_BEFORE_REPLACEMENT_COMMIT");

  if (input.inventoryItemId) {
    const [deliveredItem] = await tx<{ id: string }[]>`
      update private.product_inventory_items
      set status = 'DELIVERED', delivered_replacement_id = ${replacement.id}, delivered_at = now()
      where id = ${input.inventoryItemId}
        and status = 'RESERVED'
        and reserved_replacement_id = ${replacement.id}
      returning id
    `;
    if (!deliveredItem) throw new Error("REPLACEMENT_INVENTORY_RESERVATION_LOST");
    if (order.shop_product_id) {
      await refreshLocalInventoryTelegramStock(tx, order.shop_product_id);
    }
  }

  await tx`
    update private.orders set delivery_ciphertext = ${encrypted.ciphertext}, delivery_iv = ${encrypted.iv},
      delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion}, updated_at = now()
    where id = ${order.id} and status = 'DA_GIAO_HANG'
  `;
  const [record] = await tx<OrderFulfillmentRecord[]>`
    insert into private.order_fulfillment_records (
      order_id, order_code, record_type, replacement_of_id,
      shop_product_id_snapshot, shop_product_name_snapshot,
      provider_id, provider_code_snapshot, provider_name_snapshot,
      provider_product_id, external_product_id_snapshot, provider_product_name_snapshot,
      provider_order_id, cost_price_snapshot, sell_price_snapshot,
      warranty_policy_snapshot, delivered_at,
      delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version,
      metadata
    ) values (
      ${order.id}, ${order.order_code}, 'REPLACEMENT', ${replacement.replacement_of_fulfillment_record_id},
      ${order.shop_product_id}, ${order.product_name},
      ${replacement.provider_id}, ${replacement.provider_code_snapshot}, ${replacement.provider_name_snapshot},
      ${replacement.provider_product_id}, ${replacement.external_product_id_snapshot}, ${replacement.provider_product_name_snapshot},
      ${input.providerOrderId ?? null}, ${replacement.cost_price_snapshot}, ${order.sell_price},
      ${replacement.warranty_policy_snapshot}, now(),
      ${encrypted.ciphertext}, ${encrypted.iv}, ${encrypted.authTag}, ${encrypted.keyVersion},
      ${tx.json({
        supportCaseId: supportCase.id,
        replacementId: replacement.id,
        sequenceNumber: replacement.sequence_number,
        replacementSourceType: replacement.replacement_source_type,
        ...input.metadata,
      })}
    ) returning *
  `;
  if (!record) throw new Error("REPLACEMENT_RECORD_CREATE_FAILED");

  const [updated] = await tx<SupportCaseReplacement[]>`
    update private.support_case_replacements set status = 'SUCCESS',
      provider_order_id = ${input.providerOrderId ?? null}, fulfillment_record_id = ${record.id},
      delivery_ciphertext = ${encrypted.ciphertext}, delivery_iv = ${encrypted.iv},
      delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion},
      completed_at = now()
    where id = ${replacement.id} and status = 'PROCESSING' returning *
  `;
  if (!updated) throw new Error("REPLACEMENT_CHANGED_BEFORE_COMMIT");

  await tx`
    update private.support_cases set status = 'RESOLVED', resolution_type = 'REPLACED',
      resolution_note = 'Shop đã cấp sản phẩm thay thế.', resolved_at = now(), admin_last_action_at = now()
    where id = ${supportCase.id}
  `;
  await insertSupportCaseEvent(tx, {
    caseId: supportCase.id,
    eventType: "REPLACEMENT_SUCCEEDED",
    actorType: "SYSTEM",
    visibility: "CUSTOMER",
    message: "Shop đã cấp sản phẩm thay thế. Thông tin sử dụng mới đã sẵn sàng.",
    metadata: {},
  });
  if (replacement.replacement_source_type === "LOCAL_INVENTORY") {
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id,
      eventType: "LOCAL_INVENTORY_REPLACEMENT_SUCCEEDED",
      actorType: "SYSTEM",
      visibility: "INTERNAL",
      message: replacement.reason,
      metadata: { replacementId: replacement.id, inventoryItemId: input.inventoryItemId },
    });
  }
  await writeAuditLog({
    eventType: "REPLACEMENT_SUCCEEDED",
    actorType: "SYSTEM",
    orderId: order.id,
    outcome: "SUCCESS",
    entityType: "SUPPORT_CASE_REPLACEMENT",
    entityId: replacement.id,
    metadata: {
      caseCode: supportCase.case_code,
      sequenceNumber: replacement.sequence_number,
      fulfillmentRecordId: record.id,
      replacementSourceType: replacement.replacement_source_type,
    },
    sql: tx,
  });
  if (replacement.replacement_source_type === "LOCAL_INVENTORY") {
    await writeAuditLog({
      eventType: "LOCAL_INVENTORY_REPLACEMENT_SUCCEEDED",
      actorType: "SYSTEM",
      orderId: order.id,
      outcome: "SUCCESS",
      entityType: "SUPPORT_CASE_REPLACEMENT",
      entityId: replacement.id,
      metadata: {
        orderId: order.id,
        supportCaseId: supportCase.id,
        replacementId: replacement.id,
        inventoryItemId: input.inventoryItemId,
        reason: replacement.reason,
      },
      sql: tx,
    });
  }
  await enqueueTelegramOrderReplacementNotification(tx, {
    orderId: order.id,
    orderCode: order.order_code,
    shopProductId: order.shop_product_id,
    replacementId: replacement.id,
  });
  return { replacement: updated, fulfillmentRecord: record };
}

export async function requestSupportCaseReplacement(input: {
  caseCode: string;
  providerProductId: string;
  admin: ReplacementAdmin;
}) {
  return withTransaction(async (tx) => {
    const { supportCase, order, target } = await lockReplacementContext(tx, input.caseCode);
    const [existing] = await tx<SupportCaseReplacement[]>`
      select * from private.support_case_replacements
      where case_id = ${supportCase.id} and status in ('PENDING', 'PROCESSING', 'UNKNOWN')
      order by created_at desc limit 1
    `;
    if (existing) return { replacement: existing, duplicate: true };

    const [source] = await tx<Array<{
      provider_id: string; provider_code: string; provider_name: string;
      provider_product_id: string; external_product_id: string | null;
      product_name: string; cost_price: number;
    }>>`
      select provider.id as provider_id, provider.code as provider_code, provider.name as provider_name,
        product.id as provider_product_id, product.external_product_id,
        product.name as product_name, product.cost_price
      from private.provider_products product
      join private.providers provider on provider.id = product.provider_id
      where product.id = ${input.providerProductId}
        and product.is_active = true and product.archived_at is null
        and provider.is_active = true and provider.archived_at is null and provider.type = 'API'
      limit 1
    `;
    if (!source) throw new Error("REPLACEMENT_SOURCE_UNAVAILABLE");

    const sequenceNumber = await nextReplacementSequence(tx, supportCase.id);
    const idempotencyKey = `warranty-replacement:${supportCase.id}:${sequenceNumber}`;
    const [replacement] = await tx<SupportCaseReplacement[]>`
      insert into private.support_case_replacements (
        case_id, order_id, replacement_of_fulfillment_record_id, replacement_source_type,
        sequence_number, provider_id, provider_product_id,
        provider_code_snapshot, provider_name_snapshot, provider_product_name_snapshot,
        external_product_id_snapshot, idempotency_key, cost_price_snapshot,
        warranty_policy_snapshot, warranty_started_at, warranty_expires_at
      ) values (
        ${supportCase.id}, ${order.id}, ${target.id}, 'API_PROVIDER',
        ${sequenceNumber}, ${source.provider_id}, ${source.provider_product_id},
        ${source.provider_code}, ${source.provider_name}, ${source.product_name},
        ${source.external_product_id}, ${idempotencyKey}, ${source.cost_price},
        ${target.warranty_policy_snapshot}, ${order.warranty_started_at}, ${order.warranty_expires_at}
      ) returning *
    `;
    if (!replacement) throw new Error("REPLACEMENT_CREATE_FAILED");
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id,
      eventType: "REPLACEMENT_REQUESTED",
      actorType: "ADMIN",
      actorId: input.admin.actorId,
      visibility: "INTERNAL",
      metadata: { replacementId: replacement.id, sequenceNumber },
    });
    await writeAuditLog({
      eventType: "REPLACEMENT_REQUESTED", actorType: "ADMIN", actorId: input.admin.actorId,
      authSessionId: input.admin.authSessionId, orderId: order.id, outcome: "SUCCESS",
      ip: input.admin.ip, userAgent: input.admin.userAgent,
      entityType: "SUPPORT_CASE_REPLACEMENT", entityId: replacement.id,
      metadata: { caseCode: supportCase.case_code, sequenceNumber }, sql: tx,
    });
    return { replacement, duplicate: false };
  });
}

async function claimReplacement(replacementId: string): Promise<ReplacementExecutionContext | null> {
  return withTransaction(async (tx) => {
    const [replacement] = await tx<SupportCaseReplacement[]>`
      select * from private.support_case_replacements where id = ${replacementId} for update
    `;
    if (!replacement || replacement.status !== "PENDING") return null;
    const [claimed] = await tx<SupportCaseReplacement[]>`
      update private.support_case_replacements set status = 'PROCESSING', attempts = attempts + 1,
        last_error_code = null, last_error_safe = null
      where id = ${replacement.id} and status = 'PENDING' returning *
    `;
    if (!claimed) return null;
    const [supportCase] = await tx<SupportCase[]>`select * from private.support_cases where id = ${claimed.case_id}`;
    const [order] = await tx<Order[]>`select * from private.orders where id = ${claimed.order_id}`;
    if (!supportCase || !order) throw new Error("REPLACEMENT_CONTEXT_MISSING");
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id, eventType: "REPLACEMENT_STARTED", actorType: "SYSTEM",
      visibility: "INTERNAL", metadata: { replacementId: claimed.id, sequenceNumber: claimed.sequence_number },
    });
    return { replacement: claimed, support_case: supportCase, order };
  });
}

async function markReplacementFailure(input: {
  context: ReplacementExecutionContext;
  status: "FAILED_SAFE" | "UNKNOWN";
  code: string;
  message: string;
}) {
  return withTransaction(async (tx) => {
    const [updated] = await tx<SupportCaseReplacement[]>`
      update private.support_case_replacements set status = ${input.status},
        last_error_code = ${input.code}, last_error_safe = ${input.message}
      where id = ${input.context.replacement.id} and status = 'PROCESSING' returning *
    `;
    if (!updated) return null;
    const eventType = input.status === "UNKNOWN" ? "REPLACEMENT_UNKNOWN" : "REPLACEMENT_FAILED_SAFE";
    await insertSupportCaseEvent(tx, {
      caseId: input.context.support_case.id, eventType, actorType: "SYSTEM",
      visibility: "INTERNAL", message: input.message,
      metadata: { replacementId: updated.id, errorCode: input.code, sequenceNumber: updated.sequence_number },
    });
    await writeAuditLog({
      eventType, actorType: "SYSTEM", orderId: input.context.order.id,
      outcome: input.status === "UNKNOWN" ? "UNKNOWN" : "FAILURE",
      entityType: "SUPPORT_CASE_REPLACEMENT", entityId: updated.id,
      metadata: { caseCode: input.context.support_case.case_code, errorCode: input.code }, sql: tx,
    });
    return updated;
  });
}

export async function executeSupportCaseReplacement(replacementId: string) {
  const context = await claimReplacement(replacementId);
  if (!context) {
    const [existing] = await database()<SupportCaseReplacement[]>`
      select * from private.support_case_replacements where id = ${replacementId}
    `;
    return { replacement: existing ?? null, duplicate: true };
  }
  try {
    const adapter = getProductProviderAdapter(context.replacement.provider_code_snapshot);
    const result = await adapter.fulfillOrder({
      orderId: context.order.id,
      orderCode: context.order.order_code,
      shopProductId: context.order.shop_product_id ?? context.order.id,
      providerProductId: context.replacement.provider_product_id,
      providerCode: context.replacement.provider_code_snapshot,
      externalProductId: context.replacement.external_product_id_snapshot,
      productName: context.replacement.provider_product_name_snapshot,
      sellPrice: Number(context.order.sell_price),
      costPrice: Number(context.replacement.cost_price_snapshot),
      customerName: context.order.customer_name,
      customerContact: context.order.customer_contact,
      idempotencyKey: context.replacement.idempotency_key,
    });
    if (result.pending) {
      const replacement = await markReplacementFailure({
        context, status: "UNKNOWN", code: "PENDING_PROVIDER_SESSION",
        message: "Kho đã mở phiên xử lý nhưng chưa trả hàng hoàn chỉnh. Cần đối soát thủ công.",
      });
      return { replacement, duplicate: false };
    }
    if (!result.success) {
      const replacement = await markReplacementFailure({
        context, status: "FAILED_SAFE", code: result.errorCode ?? "PROVIDER_REJECTED",
        message: safeError(result.errorMessage ?? "Kho từ chối yêu cầu cấp hàng thay thế."),
      });
      return { replacement, duplicate: false };
    }
    if (!result.deliveryData) {
      const replacement = await markReplacementFailure({
        context, status: "UNKNOWN", code: "DELIVERY_MISSING",
        message: "Kho báo thành công nhưng chưa có dữ liệu giao hàng. Cần đối soát trước khi thao tác lại.",
      });
      return { replacement, duplicate: false };
    }

    const encrypted = encryptDeliveryData(result.deliveryData);
    const completed = await withTransaction(async (tx) => {
      const [replacement] = await tx<SupportCaseReplacement[]>`
        select * from private.support_case_replacements where id = ${context.replacement.id} for update
      `;
      if (!replacement || replacement.status !== "PROCESSING") return replacement ?? null;
      const [supportCase] = await tx<SupportCase[]>`
        select * from private.support_cases where id = ${replacement.case_id} for update
      `;
      const [order] = await tx<Order[]>`select * from private.orders where id = ${replacement.order_id} for update`;
      if (!supportCase || !order) throw new Error("REPLACEMENT_CONTEXT_MISSING");
      return completeSupportCaseReplacement(tx, {
        replacement, supportCase, order, encrypted, providerOrderId: result.providerOrderId ?? null,
      });
    });
    return { replacement: completed && "replacement" in completed ? completed.replacement : completed, duplicate: false };
  } catch (error) {
    const replacement = await markReplacementFailure({
      context, status: "UNKNOWN", code: "AMBIGUOUS_PROVIDER_RESULT", message: safeError(error),
    });
    return { replacement, duplicate: false };
  }
}

export async function createAndExecuteSupportCaseReplacement(input: {
  caseCode: string;
  providerProductId: string;
  admin: ReplacementAdmin;
}) {
  const requested = await requestSupportCaseReplacement(input);
  if (requested.replacement.status !== "PENDING") return requested;
  return executeSupportCaseReplacement(requested.replacement.id);
}

export async function getLocalInventoryReplacementOptions(
  caseCode: string,
): Promise<LocalInventoryReplacementOptions> {
  const [context] = await database()<Array<{
    shop_product_id: string | null;
    product_name: string;
    fulfillment_type: string;
    current_delivery_hint: string | null;
  }>>`
    select order_row.shop_product_id, order_row.product_name, order_row.fulfillment_type::text,
      coalesce(replacement_item.display_hint, original_item.display_hint) as current_delivery_hint
    from private.support_cases support_case
    join private.orders order_row on order_row.id = support_case.order_id
    left join private.support_case_replacements current_replacement
      on current_replacement.fulfillment_record_id = support_case.target_fulfillment_record_id
    left join private.product_inventory_items replacement_item
      on replacement_item.id = current_replacement.inventory_item_id
    left join private.product_inventory_items original_item
      on original_item.delivered_order_id = order_row.id
      and exists (
        select 1 from private.order_fulfillment_records record
        where record.id = support_case.target_fulfillment_record_id and record.record_type = 'ORIGINAL'
      )
    where support_case.case_code = ${caseCode}
    limit 1
  `;
  if (!context) throw new Error("CASE_NOT_FOUND");
  if (context.fulfillment_type !== "LOCAL_INVENTORY" || !context.shop_product_id) {
    return {
      eligible: false,
      shop_product_id: context.shop_product_id,
      product_name: context.product_name,
      current_delivery_hint: context.current_delivery_hint,
      available_count: 0,
      items: [],
    };
  }
  const items = await database()<Array<{
    id: string;
    display_hint: string | null;
    created_at: string;
    available_count: number;
  }>>`
    select id, display_hint, created_at, count(*) over()::int as available_count
    from private.product_inventory_items
    where shop_product_id = ${context.shop_product_id} and status = 'AVAILABLE'
    order by created_at, id
    limit 100
  `;
  return {
    eligible: true,
    shop_product_id: context.shop_product_id,
    product_name: context.product_name,
    current_delivery_hint: context.current_delivery_hint,
    available_count: Number(items[0]?.available_count ?? 0),
    items: items.map((item) => ({
      id: item.id,
      display_hint: item.display_hint || "Mục kho đã che thông tin",
      created_at: item.created_at,
    })),
  };
}

async function recordLocalReplacementFailure(input: {
  caseCode: string;
  admin: ReplacementAdmin;
  error: unknown;
}) {
  try {
    await withTransaction(async (tx) => {
      const [supportCase] = await tx<SupportCase[]>`
        select * from private.support_cases where case_code = ${input.caseCode}
      `;
      if (!supportCase) return;
      const code = input.error instanceof Error ? input.error.message.split(":")[0] : "LOCAL_INVENTORY_REPLACEMENT_FAILED";
      await insertSupportCaseEvent(tx, {
        caseId: supportCase.id,
        eventType: "LOCAL_INVENTORY_REPLACEMENT_FAILED",
        actorType: "ADMIN",
        actorId: input.admin.actorId,
        visibility: "INTERNAL",
        message: "Không thể hoàn tất thay thế từ kho nội bộ.",
        metadata: { errorCode: code },
      });
      await writeAuditLog({
        eventType: "LOCAL_INVENTORY_REPLACEMENT_FAILED", actorType: "ADMIN",
        actorId: input.admin.actorId, authSessionId: input.admin.authSessionId,
        orderId: supportCase.order_id, outcome: "FAILURE", ip: input.admin.ip,
        userAgent: input.admin.userAgent, entityType: "SUPPORT_CASE", entityId: supportCase.id,
        metadata: { caseCode: supportCase.case_code, errorCode: code }, sql: tx,
      });
    });
  } catch {
    // The original error remains authoritative if audit persistence is unavailable.
  }
}

export async function createLocalInventorySupportCaseReplacement(input: {
  caseCode: string;
  selectionStrategy: InventoryReplacementSelectionStrategy;
  inventoryItemId?: string | null;
  reason: string;
  admin: ReplacementAdmin;
}) {
  const reason = normalizeReason(input.reason);
  try {
    return await withTransaction(async (tx) => {
      // Resolve a completed retry before validating the case's active status. The
      // first successful attempt marks the case RESOLVED, but must remain
      // idempotently addressable without consuming another inventory item.
      await tx`select pg_advisory_xact_lock(hashtextextended(${input.caseCode}, 0))`;
      const [lockedCase] = await tx<SupportCase[]>`
        select * from private.support_cases where case_code = ${input.caseCode} for update
      `;
      if (!lockedCase) throw new Error("CASE_NOT_FOUND");
      const [persistedReplacement] = await tx<SupportCaseReplacement[]>`
        select * from private.support_case_replacements
        where case_id = ${lockedCase.id} and replacement_source_type = 'LOCAL_INVENTORY'
        order by created_at desc limit 1
      `;
      if (persistedReplacement) {
        return { replacement: persistedReplacement, duplicate: true, outOfStock: false };
      }

      const { supportCase, order, target } = await lockReplacementContext(tx, input.caseCode);
      if (order.fulfillment_type !== "LOCAL_INVENTORY" || !order.shop_product_id) {
        throw new Error("LOCAL_INVENTORY_REPLACEMENT_REQUIRED");
      }

      await refreshLocalInventoryTelegramStock(tx, order.shop_product_id);

      let item: InventoryCipherRow | undefined;
      if (input.selectionStrategy === "SPECIFIC") {
        if (!input.inventoryItemId) throw new Error("INVENTORY_ITEM_REQUIRED");
        [item] = await tx<InventoryCipherRow[]>`
          select id, shop_product_id, display_hint, status,
            delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version, created_at
          from private.product_inventory_items where id = ${input.inventoryItemId} for update
        `;
        if (!item || item.shop_product_id !== order.shop_product_id) {
          throw new Error("INVENTORY_ITEM_PRODUCT_MISMATCH");
        }
        if (item.status !== "AVAILABLE") throw new Error("INVENTORY_ITEM_NOT_AVAILABLE");
      } else {
        [item] = await tx<InventoryCipherRow[]>`
          select id, shop_product_id, display_hint, status,
            delivery_ciphertext, delivery_iv, delivery_auth_tag, delivery_key_version, created_at
          from private.product_inventory_items
          where shop_product_id = ${order.shop_product_id} and status = 'AVAILABLE'
          order by created_at, id
          for update skip locked
          limit 1
        `;
      }

      if (!item) {
        await insertSupportCaseEvent(tx, {
          caseId: supportCase.id, eventType: "LOCAL_INVENTORY_REPLACEMENT_OUT_OF_STOCK",
          actorType: "ADMIN", actorId: input.admin.actorId, visibility: "INTERNAL",
          message: "Kho nội bộ không còn mục khả dụng để thay thế.",
          metadata: { shopProductId: order.shop_product_id },
        });
        await writeAuditLog({
          eventType: "LOCAL_INVENTORY_REPLACEMENT_OUT_OF_STOCK", actorType: "ADMIN",
          actorId: input.admin.actorId, authSessionId: input.admin.authSessionId,
          orderId: order.id, outcome: "FAILURE", ip: input.admin.ip,
          userAgent: input.admin.userAgent, entityType: "SUPPORT_CASE", entityId: supportCase.id,
          metadata: { caseCode: supportCase.case_code, shopProductId: order.shop_product_id }, sql: tx,
        });
        return { replacement: null, duplicate: false, outOfStock: true };
      }
      if (!target.provider_id || !target.provider_product_id) {
        throw new Error("LOCAL_INVENTORY_SOURCE_SNAPSHOT_MISSING");
      }

      const sequenceNumber = await nextReplacementSequence(tx, supportCase.id);
      const idempotencyKey = `warranty-replacement:${supportCase.id}:${sequenceNumber}`;
      const [replacement] = await tx<SupportCaseReplacement[]>`
        insert into private.support_case_replacements (
          case_id, order_id, replacement_of_fulfillment_record_id,
          replacement_source_type, inventory_item_id, selection_strategy, reason,
          sequence_number, provider_id, provider_product_id,
          provider_code_snapshot, provider_name_snapshot, provider_product_name_snapshot,
          external_product_id_snapshot, status, idempotency_key, cost_price_snapshot,
          warranty_policy_snapshot, warranty_started_at, warranty_expires_at, attempts
        ) values (
          ${supportCase.id}, ${order.id}, ${target.id},
          'LOCAL_INVENTORY', ${item.id}, ${input.selectionStrategy}, ${reason},
          ${sequenceNumber}, ${target.provider_id}, ${target.provider_product_id},
          ${target.provider_code_snapshot}, ${target.provider_name_snapshot}, ${target.provider_product_name_snapshot},
          ${target.external_product_id_snapshot}, 'PROCESSING', ${idempotencyKey}, ${target.cost_price_snapshot},
          ${target.warranty_policy_snapshot}, ${order.warranty_started_at}, ${order.warranty_expires_at}, 1
        ) returning *
      `;
      if (!replacement) throw new Error("REPLACEMENT_CREATE_FAILED");
      const [reserved] = await tx<{ id: string }[]>`
        update private.product_inventory_items
        set status = 'RESERVED', reserved_replacement_id = ${replacement.id}, reserved_at = now()
        where id = ${item.id} and status = 'AVAILABLE'
        returning id
      `;
      if (!reserved) throw new Error("INVENTORY_ITEM_NOT_AVAILABLE");

      await insertSupportCaseEvent(tx, {
        caseId: supportCase.id, eventType: "LOCAL_INVENTORY_REPLACEMENT_REQUESTED",
        actorType: "ADMIN", actorId: input.admin.actorId, visibility: "INTERNAL", message: reason,
        metadata: { replacementId: replacement.id, sequenceNumber, selectionStrategy: input.selectionStrategy },
      });
      await insertSupportCaseEvent(tx, {
        caseId: supportCase.id, eventType: "LOCAL_INVENTORY_REPLACEMENT_RESERVED",
        actorType: "SYSTEM", visibility: "INTERNAL",
        metadata: { replacementId: replacement.id, inventoryItemId: item.id },
      });
      await writeAuditLog({
        eventType: "LOCAL_INVENTORY_REPLACEMENT_RESERVED", actorType: "ADMIN",
        actorId: input.admin.actorId, authSessionId: input.admin.authSessionId,
        orderId: order.id, outcome: "SUCCESS", ip: input.admin.ip, userAgent: input.admin.userAgent,
        entityType: "SUPPORT_CASE_REPLACEMENT", entityId: replacement.id,
        metadata: {
          orderId: order.id, supportCaseId: supportCase.id, replacementId: replacement.id,
          inventoryItemId: item.id, reason,
        },
        sql: tx,
      });

      const deliveryData = decryptDeliveryData({
        ciphertext: item.delivery_ciphertext,
        iv: item.delivery_iv,
        authTag: item.delivery_auth_tag,
        keyVersion: item.delivery_key_version,
      });
      const encrypted = encryptDeliveryData(deliveryData);
      const completed = await completeSupportCaseReplacement(tx, {
        replacement, supportCase, order, encrypted, inventoryItemId: item.id,
        metadata: { inventoryItemId: item.id, source: "LOCAL_INVENTORY", reason },
      });
      return { ...completed, duplicate: false, outOfStock: false };
    });
  } catch (error) {
    await recordLocalReplacementFailure({ caseCode: input.caseCode, admin: input.admin, error });
    throw error;
  }
}
