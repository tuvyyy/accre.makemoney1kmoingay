import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import {
  getVoucherStatusCounts,
  lockAdminVoucherById,
  updateAdminVoucher,
} from "@/lib/db/vouchers";
import { withTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import {
  validateAdminVoucherInput,
  validateAdminVoucherUsageRules,
} from "@/lib/validations/admin-voucher";
import type { AdminVoucherInput, Voucher } from "@/types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EDITABLE_FIELDS: Array<keyof AdminVoucherInput> = [
  "code", "discount_type", "discount_value", "max_discount_amount",
  "min_order_amount", "starts_at", "ends_at", "usage_limit_total",
  "usage_limit_per_customer", "is_active",
];

function safeConfig(voucher: Voucher): AdminVoucherInput {
  return {
    code: voucher.code_normalized,
    discount_type: voucher.discount_type,
    discount_value: voucher.discount_value,
    max_discount_amount: voucher.max_discount_amount,
    min_order_amount: voucher.min_order_amount,
    starts_at: voucher.starts_at,
    ends_at: voucher.ends_at,
    usage_limit_total: voucher.usage_limit_total,
    usage_limit_per_customer: voucher.usage_limit_per_customer,
    is_active: voucher.is_active,
  };
}

function changedFields(before: AdminVoucherInput, after: AdminVoucherInput) {
  return EDITABLE_FIELDS.filter((field) => before[field] !== after[field]);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "marketing.write", mutation: true });
  if (blocked) return blocked;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ ok: false, message: "Mã voucher không hợp lệ." }, { status: 400 });
  }
  const validation = validateAdminVoucherInput(await request.json().catch(() => null));
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, message: validation.message, errors: validation.errors },
      { status: 400 },
    );
  }

  const session = await getAdminSession();
  try {
    const result = await withTransaction(async (tx) => {
      const current = await lockAdminVoucherById(tx, id);
      if (!current) return { kind: "NOT_FOUND" as const };

      const counts = await getVoucherStatusCounts(tx, id);
      const activeUsage = counts.redeemedCount + counts.reservedCount;
      const usageErrors = validateAdminVoucherUsageRules({
        activeUsage,
        codeChanged: validation.data.code !== current.code_normalized,
        usageLimitTotal: validation.data.usage_limit_total,
      });
      if (Object.keys(usageErrors).length > 0) {
        return { kind: "INVALID" as const, errors: usageErrors };
      }

      const before = safeConfig(current);
      const fields = changedFields(before, validation.data);
      const updated = await updateAdminVoucher(tx, id, validation.data);
      if (!updated) return { kind: "NOT_FOUND" as const };
      const eventType = !before.is_active && validation.data.is_active
        ? "VOUCHER_ENABLED"
        : before.is_active && !validation.data.is_active
          ? "VOUCHER_DISABLED"
          : "VOUCHER_UPDATED";
      await writeAuditLog({
        eventType,
        actorType: "ADMIN",
        actorId: session?.adminId,
        authSessionId: session?.sessionId,
        outcome: "SUCCESS",
        ip: clientAddress(request),
        userAgent: request.headers.get("user-agent"),
        entityType: "VOUCHER",
        entityId: id,
        metadata: {
          voucherCode: updated.code,
          changedFields: fields,
          before,
          after: safeConfig(updated),
        },
        sql: tx,
      });
      return { kind: "OK" as const, data: updated };
    });

    if (result.kind === "NOT_FOUND") {
      return NextResponse.json({ ok: false, message: "Không tìm thấy mã giảm giá." }, { status: 404 });
    }
    if (result.kind === "INVALID") {
      return NextResponse.json({
        ok: false,
        message: Object.values(result.errors)[0],
        errors: result.errors,
      }, { status: 400 });
    }
    return NextResponse.json({ ok: true, data: result.data });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return NextResponse.json({
        ok: false,
        message: `Mã ${validation.data.code} đã tồn tại.`,
        errors: { code: `Mã ${validation.data.code} đã tồn tại.` },
      }, { status: 409 });
    }
    return NextResponse.json(
      { ok: false, message: "Không thể cập nhật mã giảm giá." },
      { status: 500 },
    );
  }
}
