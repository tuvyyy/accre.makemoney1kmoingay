import "server-only";

import { database, withTransaction } from "@/lib/database";
import { insertSupportCaseEvent } from "@/lib/db/support-cases";
import { getProductProviderAdapter } from "@/lib/product-providers";
import { encryptDeliveryData } from "@/lib/security/crypto";
import { writeAuditLog } from "@/lib/security/audit";
import type {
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

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : "Provider result is unknown";
  return message
    .replace(/[\r\n]+/g, " ")
    .replace(/\b(Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/\b(api[_-]?key|token|secret|authorization|cookie)\b\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/([?&](?:api[_-]?key|token|secret|authorization)=)[^&#\s]+/gi, "$1[REDACTED]")
    .slice(0, 240);
}

export async function requestSupportCaseReplacement(input: {
  caseCode: string;
  providerProductId: string;
  admin: ReplacementAdmin;
}) {
  return withTransaction(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${input.caseCode}, 0))`;
    const [supportCase] = await tx<SupportCase[]>`
      select * from private.support_cases where case_code = ${input.caseCode} for update
    `;
    if (!supportCase) throw new Error("CASE_NOT_FOUND");
    if (!['IN_REVIEW', 'WAITING_PROVIDER'].includes(supportCase.status)) {
      throw new Error("CASE_NOT_REPLACEABLE");
    }
    if (!supportCase.target_fulfillment_record_id) throw new Error("TARGET_FULFILLMENT_MISSING");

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

    const [order] = await tx<Order[]>`
      select * from private.orders where id = ${supportCase.order_id} for update
    `;
    if (!order || order.status !== 'DA_GIAO_HANG') throw new Error("ORDER_NOT_DELIVERED");
    const [target] = await tx<OrderFulfillmentRecord[]>`
      select * from private.order_fulfillment_records
      where id = ${supportCase.target_fulfillment_record_id} and order_id = ${order.id}
    `;
    if (!target) throw new Error("TARGET_FULFILLMENT_MISSING");

    const [sequence] = await tx<Array<{ next: number }>>`
      select coalesce(max(sequence_number), 0)::int + 1 as next
      from private.support_case_replacements where case_id = ${supportCase.id}
    `;
    const sequenceNumber = Number(sequence?.next ?? 1);
    const idempotencyKey = `warranty-replacement:${supportCase.id}:${sequenceNumber}`;
    const [replacement] = await tx<SupportCaseReplacement[]>`
      insert into private.support_case_replacements (
        case_id, order_id, replacement_of_fulfillment_record_id, sequence_number,
        provider_id, provider_product_id, provider_code_snapshot, provider_name_snapshot,
        provider_product_name_snapshot, external_product_id_snapshot,
        idempotency_key, cost_price_snapshot, warranty_policy_snapshot,
        warranty_started_at, warranty_expires_at
      ) values (
        ${supportCase.id}, ${order.id}, ${target.id}, ${sequenceNumber},
        ${source.provider_id}, ${source.provider_product_id}, ${source.provider_code}, ${source.provider_name},
        ${source.product_name}, ${source.external_product_id},
        ${idempotencyKey}, ${source.cost_price}, ${target.warranty_policy_snapshot},
        ${order.warranty_started_at}, ${order.warranty_expires_at}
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
      const updated = await markReplacementFailure({
        context, status: "UNKNOWN", code: "PENDING_PROVIDER_SESSION",
        message: "Kho đã mở phiên xử lý nhưng chưa trả hàng hoàn chỉnh. Cần đối soát thủ công.",
      });
      return { replacement: updated, duplicate: false };
    }
    if (!result.success) {
      const updated = await markReplacementFailure({
        context, status: "FAILED_SAFE", code: result.errorCode ?? "PROVIDER_REJECTED",
        message: safeError(result.errorMessage ?? "Kho từ chối yêu cầu cấp hàng thay thế."),
      });
      return { replacement: updated, duplicate: false };
    }
    if (!result.deliveryData) {
      const updated = await markReplacementFailure({
        context, status: "UNKNOWN", code: "DELIVERY_MISSING",
        message: "Kho báo thành công nhưng chưa có dữ liệu giao hàng. Cần đối soát trước khi thao tác lại.",
      });
      return { replacement: updated, duplicate: false };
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
      if (!supportCase || !['IN_REVIEW', 'WAITING_PROVIDER'].includes(supportCase.status)) {
        throw new Error("CASE_CHANGED_BEFORE_REPLACEMENT_COMMIT");
      }
      const [order] = await tx<Order[]>`select * from private.orders where id = ${replacement.order_id} for update`;
      if (!order || order.status !== "DA_GIAO_HANG") throw new Error("ORDER_CHANGED_BEFORE_REPLACEMENT_COMMIT");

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
          ${result.providerOrderId ?? null}, ${replacement.cost_price_snapshot}, ${order.sell_price},
          ${replacement.warranty_policy_snapshot}, now(),
          ${encrypted.ciphertext}, ${encrypted.iv}, ${encrypted.authTag}, ${encrypted.keyVersion},
          ${tx.json({ supportCaseId: supportCase.id, replacementId: replacement.id, sequenceNumber: replacement.sequence_number })}
        ) returning *
      `;
      if (!record) throw new Error("REPLACEMENT_RECORD_CREATE_FAILED");

      const [updated] = await tx<SupportCaseReplacement[]>`
        update private.support_case_replacements set status = 'SUCCESS',
          provider_order_id = ${result.providerOrderId ?? null},
          delivery_ciphertext = ${encrypted.ciphertext}, delivery_iv = ${encrypted.iv},
          delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion},
          completed_at = now()
        where id = ${replacement.id} and status = 'PROCESSING' returning *
      `;
      await tx`
        update private.support_cases set status = 'RESOLVED', resolution_type = 'REPLACED',
          resolution_note = 'Shop đã cấp sản phẩm thay thế.', resolved_at = now(), admin_last_action_at = now()
        where id = ${supportCase.id}
      `;
      await insertSupportCaseEvent(tx, {
        caseId: supportCase.id, eventType: "REPLACEMENT_SUCCEEDED", actorType: "SYSTEM",
        visibility: "CUSTOMER", message: "Shop đã cấp sản phẩm thay thế. Thông tin sử dụng mới đã sẵn sàng.",
        metadata: { sequenceNumber: replacement.sequence_number },
      });
      await writeAuditLog({
        eventType: "REPLACEMENT_SUCCEEDED", actorType: "SYSTEM", orderId: order.id,
        outcome: "SUCCESS", entityType: "SUPPORT_CASE_REPLACEMENT", entityId: replacement.id,
        metadata: { caseCode: supportCase.case_code, sequenceNumber: replacement.sequence_number, fulfillmentRecordId: record.id },
        sql: tx,
      });
      return updated;
    });
    return { replacement: completed, duplicate: false };
  } catch (error) {
    const updated = await markReplacementFailure({
      context, status: "UNKNOWN", code: "AMBIGUOUS_PROVIDER_RESULT", message: safeError(error),
    });
    return { replacement: updated, duplicate: false };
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
