import "server-only";

import { randomBytes } from "node:crypto";
import type { DatabaseTransaction } from "@/lib/database";
import { withTransaction } from "@/lib/database";
import {
  findActiveSupportCase,
  getAdminSupportCaseDetail,
  getPublicSupportCaseRows,
  insertSupportCase,
  insertSupportCaseEvent,
  lockOrderAndLatestFulfillment,
} from "@/lib/db/support-cases";
import { hashToken } from "@/lib/security/crypto";
import { writeAuditLog } from "@/lib/security/audit";
import { isOrderAuthorizedForSupport, type OrderSupportAuthorization } from "@/lib/support-cases/policy";
import { mapPublicSupportCase } from "@/lib/support-cases/public";
import { evaluateWarrantyEligibility } from "@/lib/services/warranty-eligibility";
import {
  assertSupportCaseTransition,
  determineSupportRequestKind,
  isTerminalSupportCase,
} from "@/lib/services/support-case-state";
import type {
  SupportCase,
  SupportCaseActorType,
  SupportCaseEvent,
  SupportCaseIssueType,
  SupportCaseResolutionType,
  SupportCaseStatus,
} from "@/types";

const CASE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type SupportCaseAuthorization = OrderSupportAuthorization;

export type SupportCaseAuditContext = {
  actorId?: string | null;
  authSessionId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
};

function randomCaseSuffix(length = 6) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (byte) => CASE_ALPHABET[byte % CASE_ALPHABET.length]).join("");
}

export function generateSupportCaseCode(now = new Date()) {
  const month = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `BH-${month}-${randomCaseSuffix()}`;
}

async function validOrderAccessToken(
  tx: DatabaseTransaction,
  orderId: string,
  token: string | null | undefined,
) {
  if (!token) return false;
  const [row] = await tx<{ valid: boolean }[]>`
    select true as valid from private.order_access_tokens
    where order_id = ${orderId} and token_hash = ${hashToken(token)}
      and revoked_at is null and expires_at > now() limit 1
  `;
  return Boolean(row?.valid);
}

export async function createSupportCase(input: {
  orderCode: string;
  issueType: SupportCaseIssueType;
  subject?: string | null;
  description: string;
  authorization: SupportCaseAuthorization;
  audit?: SupportCaseAuditContext;
}) {
  return withTransaction(async (tx) => {
    const context = await lockOrderAndLatestFulfillment(tx, input.orderCode);
    if (!context) throw new Error("ORDER_ACCESS_DENIED");
    const validToken = await validOrderAccessToken(tx, context.order.id, input.authorization.accessToken);
    if (!isOrderAuthorizedForSupport(context.order, input.authorization, validToken)) {
      throw new Error("ORDER_ACCESS_DENIED");
    }

    const existing = await findActiveSupportCase(tx, context.order.id, input.issueType);
    if (existing) {
      await writeAuditLog({
        eventType: "SUPPORT_CASE_CREATED",
        actorType: input.authorization.customerId ? "CUSTOMER" : "ANONYMOUS",
        actorId: input.authorization.customerId,
        orderId: context.order.id,
        outcome: "DUPLICATE",
        ip: input.audit?.ip,
        userAgent: input.audit?.userAgent,
        entityType: "SUPPORT_CASE",
        entityId: existing.id,
        metadata: { caseCode: existing.case_code, issueType: input.issueType },
        sql: tx,
      });
      return { supportCase: existing, duplicate: true };
    }

    const eligibility = evaluateWarrantyEligibility({
      order: context.order,
      fulfillmentRecord: context.fulfillment,
    });
    const requestKind = determineSupportRequestKind(input.issueType);

    let supportCase: SupportCase | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      supportCase = await insertSupportCase(tx, {
        caseCode: generateSupportCaseCode(),
        order: context.order,
        fulfillment: context.fulfillment,
        requestKind,
        issueType: input.issueType,
        subject: input.subject?.trim() || null,
        description: input.description.trim(),
        eligibility: eligibility.status,
      });
      if (supportCase) break;
      const raced = await findActiveSupportCase(tx, context.order.id, input.issueType);
      if (raced) {
        await writeAuditLog({
          eventType: "SUPPORT_CASE_CREATED",
          actorType: input.authorization.customerId ? "CUSTOMER" : "ANONYMOUS",
          actorId: input.authorization.customerId,
          orderId: context.order.id,
          outcome: "DUPLICATE",
          entityType: "SUPPORT_CASE",
          entityId: raced.id,
          metadata: { caseCode: raced.case_code, issueType: input.issueType, racePrevented: true },
          sql: tx,
        });
        return { supportCase: raced, duplicate: true };
      }
    }
    if (!supportCase) throw new Error("CASE_CREATE_FAILED");

    const actorType: SupportCaseActorType = input.authorization.customerId ? "CUSTOMER" : "SYSTEM";
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id,
      eventType: "CASE_CREATED",
      actorType,
      actorId: input.authorization.customerId,
      visibility: "CUSTOMER",
      message: "Yêu cầu hỗ trợ đã được tiếp nhận.",
      metadata: { requestKind, issueType: input.issueType },
    });
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id,
      eventType: "ELIGIBILITY_EVALUATED",
      actorType: "SYSTEM",
      visibility: "CUSTOMER",
      metadata: {
        status: eligibility.status,
        reason: eligibility.reason,
        startedAt: eligibility.startedAt?.toISOString() ?? null,
        expiresAt: eligibility.expiresAt?.toISOString() ?? null,
      },
    });
    await writeAuditLog({
      eventType: "SUPPORT_CASE_CREATED",
      actorType: input.authorization.customerId ? "CUSTOMER" : "ANONYMOUS",
      actorId: input.authorization.customerId,
      authSessionId: input.audit?.authSessionId,
      orderId: context.order.id,
      outcome: "SUCCESS",
      ip: input.audit?.ip,
      userAgent: input.audit?.userAgent,
      entityType: "SUPPORT_CASE",
      entityId: supportCase.id,
      metadata: { caseCode: supportCase.case_code, issueType: input.issueType, requestKind, eligibility: eligibility.status },
      sql: tx,
    });
    return { supportCase, duplicate: false };
  });
}

export async function getPublicSupportCase(supportCase: SupportCase) {
  const [row] = await getPublicSupportCaseRows({ caseCode: supportCase.case_code });
  return row ? mapPublicSupportCase(row.support_case, row.product_name, row.events) : null;
}

export async function getPublicSupportCaseList(input: { customerId?: string | null; orderId?: string | null }) {
  const rows = await getPublicSupportCaseRows(input);
  return rows.map((row) => mapPublicSupportCase(row.support_case, row.product_name, row.events));
}

export async function addCustomerSupportMessage(input: {
  caseCode: string;
  authorization: SupportCaseAuthorization;
  message: string;
  audit?: SupportCaseAuditContext;
}) {
  return withTransaction(async (tx) => {
    const [supportCase] = await tx<SupportCase[]>`
      select * from private.support_cases where case_code = ${input.caseCode} for update
    `;
    if (!supportCase) throw new Error("CASE_ACCESS_DENIED");
    const [order] = await tx<Array<{ customer_id: string | null }>>`
      select customer_id from private.orders where id = ${supportCase.order_id}
    `;
    const validToken = await validOrderAccessToken(tx, supportCase.order_id, input.authorization.accessToken);
    if (!order || !isOrderAuthorizedForSupport(order, input.authorization, validToken)) {
      throw new Error("CASE_ACCESS_DENIED");
    }
    if (isTerminalSupportCase(supportCase.status)) throw new Error("CASE_TERMINAL");

    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id,
      eventType: "CUSTOMER_MESSAGE",
      actorType: "CUSTOMER",
      actorId: input.authorization.customerId,
      visibility: "CUSTOMER",
      message: input.message.trim(),
    });
    if (supportCase.status === "WAITING_CUSTOMER") {
      assertSupportCaseTransition(supportCase.status, "IN_REVIEW");
      await tx`update private.support_cases set status = 'IN_REVIEW', customer_last_message_at = now() where id = ${supportCase.id}`;
      await insertSupportCaseEvent(tx, {
        caseId: supportCase.id,
        eventType: "STATUS_CHANGED",
        actorType: "SYSTEM",
        visibility: "CUSTOMER",
        metadata: { from: "WAITING_CUSTOMER", to: "IN_REVIEW" },
      });
    } else {
      await tx`update private.support_cases set customer_last_message_at = now() where id = ${supportCase.id}`;
    }
    await writeAuditLog({
      eventType: "CUSTOMER_MESSAGE_SENT",
      actorType: input.authorization.customerId ? "CUSTOMER" : "ANONYMOUS",
      actorId: input.authorization.customerId,
      authSessionId: input.audit?.authSessionId,
      orderId: supportCase.order_id,
      outcome: "SUCCESS",
      ip: input.audit?.ip,
      userAgent: input.audit?.userAgent,
      entityType: "SUPPORT_CASE",
      entityId: supportCase.id,
      metadata: {
        caseCode: supportCase.case_code,
        statusBefore: supportCase.status,
        statusAfter: supportCase.status === "WAITING_CUSTOMER" ? "IN_REVIEW" : supportCase.status,
      },
      sql: tx,
    });
    return supportCase;
  });
}

export type AdminCaseCommand =
  | { action: "ACCEPT" }
  | { action: "WAIT_PROVIDER" }
  | { action: "WAIT_CUSTOMER"; message: string }
  | { action: "CUSTOMER_MESSAGE"; message: string }
  | { action: "INTERNAL_NOTE"; message: string }
  | { action: "PROVIDER_CONTACTED"; message?: string; contactId?: string; channel?: string; providerReference?: string }
  | { action: "PROVIDER_RESPONSE"; message: string; providerReference?: string; result?: string; keepWaiting?: boolean }
  | { action: "RESOLVE"; resolutionType: SupportCaseResolutionType; resolutionNote: string; internalNote?: string }
  | { action: "REJECT"; reason: string; internalNote?: string };

export async function applyAdminSupportCaseCommand(input: {
  caseCode: string;
  command: AdminCaseCommand;
  admin: SupportCaseAuditContext & { actorId: string };
}) {
  return withTransaction(async (tx) => {
    const [supportCase] = await tx<SupportCase[]>`
      select * from private.support_cases where case_code = ${input.caseCode} for update
    `;
    if (!supportCase) throw new Error("CASE_NOT_FOUND");
    if (isTerminalSupportCase(supportCase.status)) throw new Error("CASE_TERMINAL");

    let nextStatus: SupportCaseStatus = supportCase.status;
    let eventType: SupportCaseEvent["event_type"] = "STATUS_CHANGED";
    let visibility: SupportCaseEvent["visibility"] = "INTERNAL";
    let message: string | null = null;
    let metadata: Record<string, unknown> = {};
    let auditEvent = "SUPPORT_CASE_STATUS_CHANGED";
    let requiresStateUpdate = false;

    switch (input.command.action) {
      case "ACCEPT":
        requiresStateUpdate = true;
        nextStatus = "IN_REVIEW"; eventType = "ADMIN_ACCEPTED"; visibility = "CUSTOMER";
        message = "Yêu cầu đang được kiểm tra.";
        auditEvent = "SUPPORT_CASE_ADMIN_ACCEPTED"; break;
      case "WAIT_PROVIDER":
        requiresStateUpdate = true;
        nextStatus = "WAITING_PROVIDER"; break;
      case "WAIT_CUSTOMER":
        requiresStateUpdate = true;
        nextStatus = "WAITING_CUSTOMER"; visibility = "CUSTOMER"; message = input.command.message; break;
      case "CUSTOMER_MESSAGE":
        eventType = "ADMIN_MESSAGE"; visibility = "CUSTOMER"; message = input.command.message;
        auditEvent = "SUPPORT_CASE_CUSTOMER_MESSAGE"; break;
      case "INTERNAL_NOTE":
        eventType = "INTERNAL_NOTE"; message = input.command.message;
        auditEvent = "SUPPORT_CASE_INTERNAL_NOTE"; break;
      case "PROVIDER_CONTACTED":
        requiresStateUpdate = supportCase.status !== "WAITING_PROVIDER";
        eventType = "PROVIDER_CONTACTED"; nextStatus = "WAITING_PROVIDER"; message = input.command.message ?? null;
        metadata = { contactId: input.command.contactId, channel: input.command.channel, providerReference: input.command.providerReference };
        auditEvent = "PROVIDER_CONTACTED"; break;
      case "PROVIDER_RESPONSE":
        eventType = "PROVIDER_RESPONSE"; message = input.command.message;
        metadata = { providerReference: input.command.providerReference, result: input.command.result };
        if (supportCase.status === "WAITING_PROVIDER" && !input.command.keepWaiting) {
          requiresStateUpdate = true;
          nextStatus = "IN_REVIEW";
        }
        auditEvent = "PROVIDER_RESPONSE_RECORDED"; break;
      case "RESOLVE":
        requiresStateUpdate = true;
        nextStatus = "RESOLVED"; eventType = "RESOLUTION_RECORDED"; visibility = "CUSTOMER";
        message = input.command.resolutionNote; metadata = { resolutionType: input.command.resolutionType };
        auditEvent = "SUPPORT_CASE_RESOLVED"; break;
      case "REJECT":
        requiresStateUpdate = true;
        nextStatus = "REJECTED"; eventType = "CASE_REJECTED"; visibility = "CUSTOMER";
        message = input.command.reason; auditEvent = "SUPPORT_CASE_REJECTED"; break;
    }

    if (requiresStateUpdate) assertSupportCaseTransition(supportCase.status, nextStatus);
    if (input.command.action === "RESOLVE") {
      await tx`
        update private.support_cases set status = 'RESOLVED', resolution_type = ${input.command.resolutionType},
          resolution_note = ${input.command.resolutionNote}, resolved_at = now(), admin_last_action_at = now()
        where id = ${supportCase.id}
      `;
    } else if (input.command.action === "REJECT") {
      await tx`
        update private.support_cases set status = 'REJECTED', resolution_type = 'OTHER',
          resolution_note = ${input.command.reason}, resolved_at = now(), admin_last_action_at = now()
        where id = ${supportCase.id}
      `;
    } else if (requiresStateUpdate) {
      await tx`update private.support_cases set status = ${nextStatus}, admin_last_action_at = now() where id = ${supportCase.id}`;
    } else {
      await tx`update private.support_cases set admin_last_action_at = now() where id = ${supportCase.id}`;
    }
    if (nextStatus !== supportCase.status && eventType !== "STATUS_CHANGED") {
      metadata = { ...metadata, from: supportCase.status, to: nextStatus };
    }
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id, eventType, actorType: "ADMIN", actorId: input.admin.actorId,
      visibility, message, metadata,
    });
    if ((input.command.action === "RESOLVE" || input.command.action === "REJECT") && input.command.internalNote) {
      await insertSupportCaseEvent(tx, {
        caseId: supportCase.id,
        eventType: "INTERNAL_NOTE",
        actorType: "ADMIN",
        actorId: input.admin.actorId,
        visibility: "INTERNAL",
        message: input.command.internalNote,
      });
    }
    await writeAuditLog({
      eventType: auditEvent, actorType: "ADMIN", actorId: input.admin.actorId,
      authSessionId: input.admin.authSessionId, orderId: supportCase.order_id,
      outcome: "SUCCESS", ip: input.admin.ip, userAgent: input.admin.userAgent,
      entityType: "SUPPORT_CASE", entityId: supportCase.id,
      metadata: {
        changedFields: nextStatus !== supportCase.status ? ["status"] : [],
        before: { status: supportCase.status }, after: { status: nextStatus },
        action: input.command.action,
      }, sql: tx,
    });
    if (nextStatus !== supportCase.status && auditEvent !== "SUPPORT_CASE_STATUS_CHANGED") {
      await writeAuditLog({
        eventType: "SUPPORT_CASE_STATUS_CHANGED", actorType: "ADMIN", actorId: input.admin.actorId,
        authSessionId: input.admin.authSessionId, orderId: supportCase.order_id,
        outcome: "SUCCESS", entityType: "SUPPORT_CASE", entityId: supportCase.id,
        metadata: {
          changedFields: ["status"],
          before: { status: supportCase.status }, after: { status: nextStatus },
          command: input.command.action,
        }, sql: tx,
      });
    }
    return supportCase;
  });
}

export async function cancelCustomerSupportCase(input: {
  caseCode: string;
  authorization: OrderSupportAuthorization;
  audit?: SupportCaseAuditContext;
}) {
  return withTransaction(async (tx) => {
    const [supportCase] = await tx<SupportCase[]>`
      select * from private.support_cases where case_code = ${input.caseCode} for update
    `;
    if (!supportCase) throw new Error("CASE_ACCESS_DENIED");
    const [order] = await tx<Array<{ customer_id: string | null }>>`
      select customer_id from private.orders where id = ${supportCase.order_id}
    `;
    const validToken = await validOrderAccessToken(tx, supportCase.order_id, input.authorization.accessToken);
    if (!order || !isOrderAuthorizedForSupport(order, input.authorization, validToken)) {
      throw new Error("CASE_ACCESS_DENIED");
    }
    if (supportCase.status !== "NEW") throw new Error("CASE_CANNOT_CANCEL");
    assertSupportCaseTransition("NEW", "CANCELLED");
    await tx`
      update private.support_cases set status = 'CANCELLED', resolution_type = 'CUSTOMER_CANCELLED',
        resolution_note = 'Khách hàng đã hủy yêu cầu.', resolved_at = now()
      where id = ${supportCase.id}
    `;
    await insertSupportCaseEvent(tx, {
      caseId: supportCase.id,
      eventType: "CASE_CANCELLED",
      actorType: "CUSTOMER",
      actorId: input.authorization.customerId,
      visibility: "CUSTOMER",
      message: "Bạn đã hủy yêu cầu hỗ trợ.",
    });
    await writeAuditLog({
      eventType: "SUPPORT_CASE_CANCELLED",
      actorType: "CUSTOMER",
      actorId: input.authorization.customerId,
      authSessionId: input.audit?.authSessionId,
      orderId: supportCase.order_id,
      outcome: "SUCCESS",
      ip: input.audit?.ip,
      userAgent: input.audit?.userAgent,
      entityType: "SUPPORT_CASE",
      entityId: supportCase.id,
      metadata: { caseCode: supportCase.case_code },
      sql: tx,
    });
    return supportCase;
  });
}

export { getAdminSupportCaseDetail };
