import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminCustomers } from "@/lib/db";
import { database, withTransaction } from "@/lib/database";
import { getAdminSession } from "@/lib/auth/session";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";
import { writeAuditLog } from "@/lib/security/audit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { hasCustomerApprovalSchema } from "@/lib/auth/customer-approval-schema";
import type { AdminCustomer } from "@/types";
import { createPhoneCustomer } from "@/lib/otp/portal-service";
import { portalError, portalHeaders, portalUnavailable } from "@/lib/otp/portal-http";
import { normalizePhone } from "@/lib/otp/portal-policy";
import { hashPassword, validatePassword } from "@/lib/security/password";

type UserAction = "APPROVE" | "REJECT" | "SUSPEND" | "REACTIVATE" | "UPDATE";

const actions = new Set<UserAction>(["APPROVE", "REJECT", "SUSPEND", "REACTIVATE", "UPDATE"]);

export async function GET(request: Request) {
  const unauthorized = await requireAdminApi(request, { permission: "customers.read" });
  if (unauthorized) return unauthorized;
  return NextResponse.json({ ok: true, data: await getAdminCustomers() });
}

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "customers.write", mutation: true })
    ?? portalUnavailable();
  if (blocked) return blocked;
  try {
    const body = await request.json().catch(() => null);
    const created = await createPhoneCustomer(
      typeof body?.phone === "string" ? body.phone : "",
      typeof body?.password === "string" ? body.password : "",
      "APPROVED",
      typeof body?.name === "string" ? body.name : undefined,
    );
    const session = await getAdminSession();
    await writeAuditLog({
      eventType: "ADMIN_CUSTOMER_CREATED", actorType: "ADMIN",
      actorId: session && !isDevAdminAuthBypassEnabled() ? session.adminId : null,
      authSessionId: session?.sessionId, outcome: "SUCCESS", ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"), entityType: "CUSTOMER", entityId: created.id,
    });
    const [customer] = await database()<(AdminCustomer & { phone: string })[]>`
      select id, name, email, phone, contact, approval_status, is_active,
        approved_at::text, rejected_at::text, created_at::text, updated_at::text
      from private.customers where id=${created.id}`;
    return NextResponse.json({ ok: true, data: customer }, { headers: portalHeaders });
  } catch (error) {
    return portalError(error);
  }
}

export async function PATCH(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "customers.write", mutation: true });
  if (blocked) return blocked;

  const body = await request.json().catch(() => null) as {
    customerId?: unknown;
    action?: unknown;
    name?: unknown;
    phone?: unknown;
    contact?: unknown;
    email?: unknown;
    password?: unknown;
  } | null;
  const customerId = typeof body?.customerId === "string" ? body.customerId : "";
  const action = typeof body?.action === "string" ? body.action as UserAction : null;
  if (!/^[0-9a-f-]{36}$/i.test(customerId) || !action || !actions.has(action)) {
    return NextResponse.json({ ok: false, message: "Yêu cầu không hợp lệ." }, { status: 400 });
  }

  const session = await getAdminSession();
  const approvedBy = session && !isDevAdminAuthBypassEnabled() ? session.adminId : null;
  const fullApprovalSchema = await hasCustomerApprovalSchema();

  if (action === "UPDATE") {
    const name = typeof body?.name === "string" ? body.name.trim() : undefined;
    const rawPhone = typeof body?.phone === "string" ? body.phone.trim() : typeof body?.contact === "string" ? body.contact.trim() : undefined;
    const phone = rawPhone !== undefined ? (rawPhone ? normalizePhone(rawPhone) : null) : undefined;
    if (rawPhone && !phone) {
      return NextResponse.json({ ok: false, message: "Số điện thoại không hợp lệ." }, { status: 400 });
    }
    const rawEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : undefined;
    const email = rawEmail !== undefined ? (rawEmail || null) : undefined;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ ok: false, message: "Địa chỉ email không hợp lệ." }, { status: 400 });
    }
    const password = typeof body?.password === "string" && body.password.trim().length > 0 ? body.password.trim() : undefined;
    if (password && !validatePassword(password)) {
      return NextResponse.json({ ok: false, message: "Mật khẩu mới phải từ 12–128 ký tự." }, { status: 400 });
    }

    try {
      const passwordHash = password ? await hashPassword(password) : undefined;
      const updated = await withTransaction(async (tx) => {
        const [before] = await tx<{ id: string; name: string | null; phone: string | null; contact: string | null; email: string | null; is_active: boolean; approval_status: string }[]>`
          select id, name, phone, contact, email, is_active, approval_status from private.customers where id = ${customerId} for update
        `;
        if (!before) return false;

        const newName = name !== undefined ? (name || null) : before.name;
        const newPhone = phone !== undefined ? phone : before.phone;
        const newContact = phone !== undefined ? phone : (before.contact || before.phone);
        const newEmail = email !== undefined ? email : before.email;

        const rows = await tx<{ id: string }[]>`
          update private.customers set
            name = ${newName},
            phone = ${newPhone},
            contact = ${newContact},
            email = ${newEmail},
            password_hash = coalesce(${passwordHash ?? null}, password_hash),
            password_changed_at = case when ${passwordHash !== undefined} then now() else password_changed_at end,
            updated_at = now()
          where id = ${customerId}
          returning id
        `;

        if (!rows[0]) return false;

        if (passwordHash) {
          await tx`
            update private.customer_sessions set revoked_at = now()
            where customer_id = ${customerId} and revoked_at is null
          `;
        }

        const [after] = await tx<{ id: string; name: string | null; phone: string | null; contact: string | null; email: string | null; is_active: boolean; approval_status: string }[]>`
          select id, name, phone, contact, email, is_active, approval_status from private.customers where id = ${customerId}
        `;

        await writeAuditLog({
          eventType: "ADMIN_CUSTOMER_UPDATED",
          actorType: "ADMIN",
          actorId: approvedBy,
          authSessionId: session?.sessionId,
          outcome: "SUCCESS",
          ip: clientAddress(request),
          userAgent: request.headers.get("user-agent"),
          entityType: "CUSTOMER",
          entityId: customerId,
          metadata: {
            changedFields: [
              ...(name !== undefined ? ["name"] : []),
              ...(phone !== undefined ? ["phone", "contact"] : []),
              ...(email !== undefined ? ["email"] : []),
              ...(passwordHash ? ["password"] : []),
            ],
            before,
            after,
          },
          sql: tx,
        });

        return true;
      });

      if (!updated) {
        return NextResponse.json({ ok: false, message: "Không tìm thấy tài khoản." }, { status: 404 });
      }

      const [customer] = fullApprovalSchema
        ? await database()<AdminCustomer[]>`
            select id, name, email, phone, contact, approval_status, is_active,
              approved_at::text, rejected_at::text, created_at::text, updated_at::text
            from private.customers where id = ${customerId}
          `
        : await database()<AdminCustomer[]>`
            select id, name, email, phone, contact,
              case when is_active then 'APPROVED' else 'PENDING' end::text as approval_status,
              is_active, null::text as approved_at, null::text as rejected_at,
              created_at::text, updated_at::text
            from private.customers where id = ${customerId}
          `;
      return NextResponse.json({ ok: true, data: customer });
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === "23505") {
        const msg = String((err as Error).message || "");
        if (msg.includes("phone") || msg.includes("contact")) {
          return NextResponse.json({ ok: false, message: "Số điện thoại này đã được sử dụng bởi tài khoản khác." }, { status: 409 });
        }
        if (msg.includes("email")) {
          return NextResponse.json({ ok: false, message: "Email này đã được sử dụng bởi tài khoản khác." }, { status: 409 });
        }
        return NextResponse.json({ ok: false, message: "Thông tin liên hệ đã bị trùng với tài khoản khác." }, { status: 409 });
      }
      return NextResponse.json({ ok: false, message: (err as Error).message || "Lỗi khi cập nhật tài khoản." }, { status: 500 });
    }
  }

  let updated: boolean;
  if (fullApprovalSchema) {
    updated = await withTransaction(async (tx) => {
    const [before] = await tx<{ approval_status: string; is_active: boolean }[]>`
      select approval_status, is_active from private.customers where id = ${customerId} for update
    `;
    const rows = action === "APPROVE"
      ? await tx<{ id: string }[]>`
          update private.customers set
            approval_status = 'APPROVED', is_active = true,
            approved_at = now(), approved_by = ${approvedBy}, rejected_at = null,
            updated_at = now()
          where id = ${customerId} and password_hash is not null
          returning id
        `
      : action === "REJECT"
        ? await tx<{ id: string }[]>`
            update private.customers set
              approval_status = 'REJECTED', is_active = false,
              approved_at = null, approved_by = null, rejected_at = now(),
              updated_at = now()
            where id = ${customerId} and password_hash is not null
            returning id
          `
        : action === "SUSPEND"
          ? await tx<{ id: string }[]>`
              update private.customers set is_active = false, updated_at = now()
              where id = ${customerId} and password_hash is not null
              returning id
            `
          : await tx<{ id: string }[]>`
              update private.customers set
                approval_status = 'APPROVED', is_active = true,
                approved_at = coalesce(approved_at, now()),
                approved_by = coalesce(approved_by, ${approvedBy}),
                rejected_at = null, updated_at = now()
              where id = ${customerId} and password_hash is not null
              returning id
            `;

    if (!rows[0]) return false;
    if (action === "REJECT" || action === "SUSPEND") {
      await tx`
        update private.customer_sessions set revoked_at = now()
        where customer_id = ${customerId} and revoked_at is null
      `;
    }
    const [after] = await tx<{ approval_status: string; is_active: boolean }[]>`
      select approval_status, is_active from private.customers where id = ${customerId}
    `;
    await writeAuditLog({
      eventType: `ADMIN_CUSTOMER_${action}`, actorType: "ADMIN", actorId: approvedBy,
      authSessionId: session?.sessionId, outcome: "SUCCESS", ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"), entityType: "CUSTOMER", entityId: customerId,
      metadata: { changedFields: ["approval_status", "is_active"], before, after }, sql: tx,
    });
    return true;
    });
  } else {
    updated = await withTransaction(async (tx) => {
      const [before] = await tx<{ is_active: boolean }[]>`
        select is_active from private.customers where id = ${customerId} for update
      `;
      const enable = action === "APPROVE" || action === "REACTIVATE";
      const rows = await tx<{ id: string }[]>`
        update private.customers set is_active = ${enable}, updated_at = now()
        where id = ${customerId} and password_hash is not null
        returning id
      `;
      if (!rows[0]) return false;
      if (!enable) {
        await tx`update private.customer_sessions set revoked_at = now() where customer_id = ${customerId} and revoked_at is null`;
      }
      const [after] = await tx<{ is_active: boolean }[]>`
        select is_active from private.customers where id = ${customerId}
      `;
      await writeAuditLog({
        eventType: `ADMIN_CUSTOMER_${action}`, actorType: "ADMIN", actorId: approvedBy,
        authSessionId: session?.sessionId, outcome: "SUCCESS", ip: clientAddress(request),
        userAgent: request.headers.get("user-agent"), entityType: "CUSTOMER", entityId: customerId,
        metadata: { changedFields: ["is_active"], before, after }, sql: tx,
      });
      return true;
    });
  }

  if (!updated) {
    return NextResponse.json({ ok: false, message: "Không tìm thấy tài khoản." }, { status: 404 });
  }

  const [customer] = fullApprovalSchema
    ? await database()<AdminCustomer[]>`
        select id, name, email, phone, contact, approval_status, is_active,
          approved_at::text, rejected_at::text, created_at::text, updated_at::text
        from private.customers where id = ${customerId}
      `
    : await database()<AdminCustomer[]>`
        select id, name, email, phone, contact,
          case when is_active then 'APPROVED' else 'PENDING' end::text as approval_status,
          is_active, null::text as approved_at, null::text as rejected_at,
          created_at::text, updated_at::text
        from private.customers where id = ${customerId}
      `;
  return NextResponse.json({ ok: true, data: customer });
}
