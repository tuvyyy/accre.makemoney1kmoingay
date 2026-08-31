import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { ADMIN_ROLES, normalizeAdminRole, type AdminRole } from "@/lib/auth/rbac";
import { getAdminSession } from "@/lib/auth/session";
import { withTransaction } from "@/lib/database";
import { getAdminUsers } from "@/lib/db/admin-users";
import { writeAuditLog } from "@/lib/security/audit";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIONS = ["SET_ROLE", "SET_ACTIVE", "REVOKE_SESSIONS"] as const;
type Action = (typeof ACTIONS)[number];

export async function GET(request: Request) {
  const blocked = await requireAdminApi(request, { permission: "admins.manage" });
  if (blocked) return blocked;
  return NextResponse.json({ ok: true, data: await getAdminUsers() });
}

export async function PATCH(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "admins.manage", mutation: true, reauth: true });
  if (blocked) return blocked;

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const adminId = typeof body?.admin_id === "string" ? body.admin_id : "";
  const action = typeof body?.action === "string" ? body.action as Action : null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const role = typeof body?.role === "string" ? body.role as AdminRole : null;
  const active = typeof body?.is_active === "boolean" ? body.is_active : null;
  if (!UUID_PATTERN.test(adminId) || !action || !ACTIONS.includes(action) || reason.length < 5 || reason.length > 300) {
    return NextResponse.json({ ok: false, message: "Dữ liệu thay đổi quyền không hợp lệ." }, { status: 400 });
  }
  if (action === "SET_ROLE" && (!role || !ADMIN_ROLES.includes(role))) {
    return NextResponse.json({ ok: false, message: "Vai trò không hợp lệ." }, { status: 400 });
  }
  if (action === "SET_ACTIVE" && active === null) {
    return NextResponse.json({ ok: false, message: "Trạng thái admin không hợp lệ." }, { status: 400 });
  }

  const session = await getAdminSession();
  if (!session) return NextResponse.json({ ok: false, message: "Phiên đăng nhập đã hết hạn." }, { status: 401 });
  if (session.adminId === adminId) {
    return NextResponse.json({ ok: false, message: "Không thể thay đổi quyền hoặc phiên của chính bạn." }, { status: 409 });
  }

  try {
    await withTransaction(async (tx) => {
      const [target] = await tx<{ id: string; email: string; role: string; is_active: boolean }[]>`
        select id, email, role, is_active from private.admin_users where id = ${adminId} for update
      `;
      if (!target) throw Object.assign(new Error("Không tìm thấy admin."), { status: 404 });

      const targetRole = normalizeAdminRole(target.role);
      const removesActiveOwner = targetRole === "OWNER" && target.is_active && (
        (action === "SET_ROLE" && role !== "OWNER") ||
        (action === "SET_ACTIVE" && active === false)
      );
      if (removesActiveOwner) {
        const [owners] = await tx<{ count: number | string }[]>`
          select count(*) as count from private.admin_users
          where is_active = true and role in ('OWNER', 'ADMIN')
        `;
        if (Number(owners.count) <= 1) {
          throw Object.assign(new Error("Hệ thống phải luôn còn ít nhất một Chủ hệ thống đang hoạt động."), { status: 409 });
        }
      }

      if (action === "SET_ROLE") {
        await tx`update private.admin_users set role = ${role}, session_version = session_version + 1, updated_at = now() where id = ${adminId}`;
      } else if (action === "SET_ACTIVE") {
        await tx`update private.admin_users set is_active = ${active}, session_version = session_version + 1, updated_at = now() where id = ${adminId}`;
      } else {
        await tx`update private.admin_users set session_version = session_version + 1, updated_at = now() where id = ${adminId}`;
      }
      await tx`update private.admin_sessions set revoked_at = now() where admin_user_id = ${adminId} and revoked_at is null`;

      await writeAuditLog({
        eventType: "ADMIN_ACCESS_CHANGED",
        actorType: "ADMIN",
        actorId: session.adminId,
        authSessionId: session.sessionId,
        outcome: "SUCCESS",
        ip: clientAddress(request),
        userAgent: request.headers.get("user-agent"),
        entityType: "ADMIN_USER",
        entityId: adminId,
        metadata: {
          action,
          reason,
          targetEmail: target.email,
          before: { role: targetRole, isActive: target.is_active },
          after: {
            role: action === "SET_ROLE" ? role : targetRole,
            isActive: action === "SET_ACTIVE" ? active : target.is_active,
          },
        },
        sql: tx,
      });
    });
  } catch (error) {
    const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 500;
    const message = status < 500 && error instanceof Error ? error.message : "Không thể cập nhật quyền admin.";
    return NextResponse.json({ ok: false, message }, { status });
  }

  return NextResponse.json({ ok: true, data: await getAdminUsers() });
}
