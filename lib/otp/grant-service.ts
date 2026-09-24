import "server-only";
import { database, withTransaction, withDatabaseReadRetry } from "@/lib/database";
import { appLogger } from "@/lib/security/logger";

export type GrantStatus = "ACTIVE" | "REVOKED" | "EXPIRED";

export type GrantItem = {
  id: string;
  account_id: string;
  customer_id: string;
  account_email: string;
  account_label: string | null;
  customer_code: string;
  username: string;
  status: GrantStatus;
  assigned_at: string;
  expires_at: string | null;
  revoked_at: string | null;
};

export async function assignGrant(input: {
  accountId: string;
  customerId: string;
  expiresAt?: Date | null;
}): Promise<{ ok: boolean; grantId: string; message?: string }> {
  return withTransaction(async (tx) => {
    // 1. Lock account row for update to prevent concurrent capacity oversubscription
    const [account] = await tx<{ id: string; status: string; max_users: number }[]>`
      select id, status, max_users
      from otp.accounts
      where id = ${input.accountId}
      for update
    `;

    if (!account) {
      throw new Error("Tài khoản không tồn tại");
    }

    if (account.status !== "ACTIVE") {
      throw new Error(`Tài khoản đang ở trạng thái ${account.status}, không thể cấp phát`);
    }

    // 2. Check customer status
    const [customer] = await tx<{ id: string; status: string }[]>`
      select id, status
      from otp.customers
      where id = ${input.customerId}
      limit 1
    `;

    if (!customer) {
      throw new Error("Khách hàng không tồn tại");
    }

    if (customer.status !== "ACTIVE") {
      throw new Error(`Khách hàng đang ở trạng thái ${customer.status}, không thể cấp phát`);
    }

    // 3. Check existing grant for (accountId, customerId)
    const [existing] = await tx<{ id: string; status: string; expires_at: Date | null }[]>`
      select id, status, expires_at
      from otp.account_grants
      where account_id = ${input.accountId} and customer_id = ${input.customerId}
      limit 1
    `;

    const isCurrentlyActive = existing && existing.status === "ACTIVE"
      && (!existing.expires_at || new Date(existing.expires_at) > new Date());

    if (isCurrentlyActive) {
      return { ok: true, grantId: existing.id, message: "Khách hàng đã được cấp quyền cho tài khoản này" };
    }

    // 4. Count current active grants on this account
    const [grantCountRow] = await tx<{ count: number }[]>`
      select count(*)::int as count
      from otp.account_grants
      where account_id = ${input.accountId}
        and status = 'ACTIVE'
        and (expires_at is null or expires_at > now())
    `;

    const currentCount = Number(grantCountRow?.count ?? 0);
    if (currentCount >= account.max_users) {
      appLogger.capacityAllocationFailure({
        customerId: input.customerId,
        accountId: input.accountId,
        reason: `ACCOUNT_MAX_USERS_REACHED (${currentCount}/${account.max_users})`,
      });
      throw new Error(`Tài khoản đã đạt giới hạn tối đa (${currentCount}/${account.max_users} người dùng)`);
    }

    const expiresAt = input.expiresAt ? input.expiresAt.toISOString() : null;

    if (existing) {
      // Reactivate existing grant
      await tx`
        update otp.account_grants set
          status = 'ACTIVE',
          assigned_at = now(),
          expires_at = ${expiresAt},
          revoked_at = null
        where id = ${existing.id}
      `;
      return { ok: true, grantId: existing.id };
    }

    // Insert new grant
    const [created] = await tx<{ id: string }[]>`
      insert into otp.account_grants (
        account_id, customer_id, status, assigned_at, expires_at
      ) values (
        ${input.accountId}, ${input.customerId}, 'ACTIVE', now(), ${expiresAt}
      )
      returning id
    `;

    return { ok: true, grantId: created.id };
  });
}

export async function revokeGrant(accountId: string, customerId: string): Promise<boolean> {
  const sql = database();
  const result = await sql`
    update otp.account_grants set
      status = 'REVOKED',
      revoked_at = now()
    where account_id = ${accountId} and customer_id = ${customerId} and status = 'ACTIVE'
    returning id
  `;
  return result.length > 0;
}

export async function revokeGrantById(grantId: string): Promise<boolean> {
  const sql = database();
  const result = await sql`
    update otp.account_grants set
      status = 'REVOKED',
      revoked_at = now()
    where id = ${grantId} and status = 'ACTIVE'
    returning id
  `;
  return result.length > 0;
}

/**
 * Auto-allocates an available active account with spare capacity to the customer.
 * Uses SELECT ... FOR UPDATE SKIP LOCKED to prevent race conditions during concurrent allocations.
 */
export async function autoAllocateAccount(customerId: string): Promise<{
  ok: boolean;
  accountId?: string;
  accountEmail?: string;
  message?: string;
}> {
  return withTransaction(async (tx) => {
    // Check customer is active
    const [customer] = await tx<{ id: string; status: string }[]>`
      select id, status from otp.customers where id = ${customerId}
    `;
    if (!customer || customer.status !== "ACTIVE") {
      throw new Error("Khách hàng không tồn tại hoặc không ở trạng thái ACTIVE");
    }

    // Find candidate account with capacity and lock it
    const [availableAccount] = await tx<{ id: string; email: string; max_users: number }[]>`
      with account_usage as (
        select
          a.id,
          a.email,
          a.max_users,
          count(g.id) filter (
            where g.status = 'ACTIVE' and (g.expires_at is null or g.expires_at > now())
          )::int as active_grants
        from otp.accounts a
        left join otp.account_grants g on g.account_id = a.id
        where a.status = 'ACTIVE'
          and not exists (
            select 1 from otp.account_grants cg
            where cg.account_id = a.id
              and cg.customer_id = ${customerId}
              and cg.status = 'ACTIVE'
              and (cg.expires_at is null or cg.expires_at > now())
          )
        group by a.id, a.email, a.max_users
        having count(g.id) filter (
          where g.status = 'ACTIVE' and (g.expires_at is null or g.expires_at > now())
        ) < a.max_users
      )
      select a.id, a.email, a.max_users
      from otp.accounts a
      join account_usage u on u.id = a.id
      order by u.active_grants desc, a.created_at asc
      limit 1
      for update skip locked
    `;

    if (!availableAccount) {
      appLogger.capacityAllocationFailure({
        customerId,
        reason: "NO_AVAILABLE_ACCOUNT_WITH_CAPACITY",
      });
      return { ok: false, message: "Không còn tài khoản nào khả dụng có chỗ trống" };
    }

    // Double check capacity under row lock
    const [grantCountRow] = await tx<{ count: number }[]>`
      select count(*)::int as count
      from otp.account_grants
      where account_id = ${availableAccount.id}
        and status = 'ACTIVE'
        and (expires_at is null or expires_at > now())
    `;

    if (Number(grantCountRow?.count ?? 0) >= availableAccount.max_users) {
      appLogger.capacityAllocationFailure({
        customerId,
        accountId: availableAccount.id,
        reason: "SLOT_TAKEN_BY_CONCURRENT_TRANSACTION",
      });
      return { ok: false, message: "Tài khoản vừa hết slot, vui lòng thử lại" };
    }

    // Assign
    await tx`
      insert into otp.account_grants (
        account_id, customer_id, status, assigned_at
      ) values (
        ${availableAccount.id}, ${customerId}, 'ACTIVE', now()
      )
      on conflict (account_id, customer_id) do update set
        status = 'ACTIVE',
        assigned_at = now(),
        revoked_at = null,
        expires_at = null
    `;

    return {
      ok: true,
      accountId: availableAccount.id,
      accountEmail: availableAccount.email,
    };
  });
}

export async function listGrants(params: {
  search?: string;
  status?: GrantStatus | "ALL";
  page?: number;
  pageSize?: number;
}): Promise<{
  items: GrantItem[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize || 20));
  const offset = (page - 1) * pageSize;
  const search = params.search?.trim().toLowerCase() || "";
  const status = params.status || "ALL";

  const searchPattern = `%${search.replace(/[%_\\]/g, "\\$&")}%`;

  const rows = await withDatabaseReadRetry((sql) => sql<Array<{
    total_count: number;
    items: GrantItem[];
  }>>`
    with filtered as (
      select
        g.id, g.account_id, g.customer_id, g.status,
        g.assigned_at::text, g.expires_at::text, g.revoked_at::text,
        a.email as account_email, a.label as account_label,
        c.customer_code, c.username
      from otp.account_grants g
      join otp.accounts a on a.id = g.account_id
      join otp.customers c on c.id = g.customer_id
      where (${status} = 'ALL' or g.status = ${status})
        and (
          ${search} = ''
          or lower(a.email) ilike ${searchPattern} escape '\\'
          or lower(c.customer_code) ilike ${searchPattern} escape '\\'
          or lower(c.username) ilike ${searchPattern} escape '\\'
        )
    ), paged as (
      select * from filtered
      order by assigned_at desc
      limit ${pageSize} offset ${offset}
    )
    select
      (select count(*)::int from filtered) as total_count,
      coalesce(jsonb_agg(to_jsonb(paged)), '[]'::jsonb) as items
    from paged
  `);

  const result = rows[0] || { total_count: 0, items: [] };

  return {
    items: result.items as GrantItem[],
    total: Number(result.total_count || 0),
    page,
    pageSize,
  };
}
