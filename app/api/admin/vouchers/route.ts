import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminVouchersPage, insertAdminVoucher } from "@/lib/db/vouchers";
import { withTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { validateAdminVoucherInput } from "@/lib/validations/admin-voucher";
import type { AdminVoucherStatus } from "@/types";

export const dynamic = "force-dynamic";

const STATUSES = new Set<AdminVoucherStatus | "ALL">([
  "ALL", "RUNNING", "UPCOMING", "EXPIRED", "DISABLED", "EXHAUSTED",
]);

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "marketing.read" });
  if (authError) return authError;

  const params = new URL(request.url).searchParams;
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  const pageSize = Number.parseInt(params.get("page_size") ?? "40", 10);
  const status = (params.get("status")?.toUpperCase() ?? "RUNNING") as AdminVoucherStatus | "ALL";
  if (!Number.isSafeInteger(page) || page < 1
    || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 40
    || !STATUSES.has(status)) {
    return NextResponse.json({ ok: false, message: "Bộ lọc không hợp lệ." }, { status: 400 });
  }

  const data = await getAdminVouchersPage({
    page,
    pageSize,
    query: params.get("q") ?? "",
    status,
  });
  return NextResponse.json(
    { ok: true, data },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "marketing.write", mutation: true });
  if (blocked) return blocked;

  const validation = validateAdminVoucherInput(await request.json().catch(() => null));
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, message: validation.message, errors: validation.errors },
      { status: 400 },
    );
  }

  const session = await getAdminSession();
  try {
    const voucher = await withTransaction(async (tx) => {
      const created = await insertAdminVoucher(tx, validation.data);
      await writeAuditLog({
        eventType: "VOUCHER_CREATED",
        actorType: "ADMIN",
        actorId: session?.adminId,
        authSessionId: session?.sessionId,
        outcome: "SUCCESS",
        ip: clientAddress(request),
        userAgent: request.headers.get("user-agent"),
        entityType: "VOUCHER",
        entityId: created.id,
        metadata: { voucherCode: created.code, after: validation.data },
        sql: tx,
      });
      return created;
    });
    return NextResponse.json({ ok: true, data: voucher }, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return NextResponse.json({
        ok: false,
        message: `Mã ${validation.data.code} đã tồn tại.`,
        errors: { code: `Mã ${validation.data.code} đã tồn tại.` },
      }, { status: 409 });
    }
    return NextResponse.json(
      { ok: false, message: "Không thể tạo mã giảm giá." },
      { status: 500 },
    );
  }
}
