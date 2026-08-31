import "server-only";
import { withDatabaseReadRetry } from "@/lib/database";
import { normalizeAdminRole, type AdminRole } from "@/lib/auth/rbac";

type AdminUserRow = {
  id: string;
  email: string;
  role: string;
  is_active: boolean;
  mfa_enabled: boolean;
  created_at: string;
  updated_at: string;
  active_sessions: number | string;
  last_seen_at: string | null;
};

export type AdminUserListItem = Omit<AdminUserRow, "role" | "active_sessions"> & {
  role: AdminRole;
  active_sessions: number;
};

export async function getAdminUsers(): Promise<AdminUserListItem[]> {
  const rows = await withDatabaseReadRetry((sql) => sql<AdminUserRow[]>`
    select u.id, u.email, u.role, u.is_active, u.mfa_enabled,
      u.created_at, u.updated_at,
      count(s.id) filter (
        where s.revoked_at is null and s.expires_at > now() and s.absolute_expires_at > now()
      ) as active_sessions,
      max(s.last_seen_at) filter (where s.revoked_at is null) as last_seen_at
    from private.admin_users u
    left join private.admin_sessions s on s.admin_user_id = u.id
    group by u.id
    order by u.is_active desc, u.created_at asc, u.id
  `);

  return rows.map((row) => ({
    ...row,
    role: normalizeAdminRole(row.role),
    active_sessions: Number(row.active_sessions),
  }));
}
