import "server-only";
import { database, withTransaction, withDatabaseReadRetry } from "@/lib/database";
import { hashPassword, validatePassword } from "@/lib/security/password";

export type CustomerStatus = "ACTIVE" | "SUSPENDED" | "DISABLED";

export type CustomerSummary = {
  id: string;
  customer_code: string;
  username: string;
  status: CustomerStatus;
  account_count: number;
  device_count: number;
  created_at: string;
  updated_at: string;
};

export type CustomerDetail = CustomerSummary & {
  accounts: Array<{
    grant_id: string;
    account_id: string;
    email: string;
    label: string | null;
    status: string;
    assigned_at: string;
    expires_at: string | null;
  }>;
  devices: Array<{
    id: string;
    device_name: string | null;
    user_agent: string | null;
    first_seen_at: string;
    last_seen_at: string;
    revoked_at: string | null;
    status: string;
  }>;
};

export function generateCustomerCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "C";
  for (let i = 0; i < 7; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function createCustomer(input: {
  username: string;
  password: string;
  customerCode?: string;
  status?: CustomerStatus;
}): Promise<{ id: string; customerCode: string }> {
  const username = input.username.trim().toLowerCase();
  if (!username || username.length < 3) {
    throw new Error("Tên đăng nhập phải có ít nhất 3 ký tự");
  }

  if (!validatePassword(input.password)) {
    throw new Error("Mật khẩu phải từ 8 đến 128 ký tự");
  }

  const customerCode = input.customerCode?.trim().toUpperCase() || generateCustomerCode();
  const passwordHash = await hashPassword(input.password);
  const status: CustomerStatus = input.status || "ACTIVE";

  const sql = database();
  const [created] = await sql<{ id: string; customer_code: string }[]>`
    insert into otp.customers (
      customer_code, username, password_hash, status
    ) values (
      ${customerCode}, ${username}, ${passwordHash}, ${status}
    )
    returning id, customer_code
  `;

  return { id: created.id, customerCode: created.customer_code };
}

export async function resetCustomerPassword(customerId: string, newPassword: string): Promise<boolean> {
  if (!validatePassword(newPassword)) {
    throw new Error("Mật khẩu mới phải từ 8 đến 128 ký tự");
  }

  const passwordHash = await hashPassword(newPassword);

  await withTransaction(async (tx) => {
    await tx`
      update otp.customers set
        password_hash = ${passwordHash},
        updated_at = now()
      where id = ${customerId}
    `;

    // Revoke all existing customer sessions
    await tx`
      update otp.customer_sessions set
        revoked_at = now()
      where customer_id = ${customerId} and revoked_at is null
    `;
  });

  return true;
}

export async function updateCustomerStatus(customerId: string, status: CustomerStatus): Promise<boolean> {
  const sql = database();
  const result = await sql`
    update otp.customers set
      status = ${status},
      updated_at = now()
    where id = ${customerId}
    returning id
  `;

  if (status !== "ACTIVE") {
    // Revoke active sessions if suspended or disabled
    await sql`
      update otp.customer_sessions set revoked_at = now()
      where customer_id = ${customerId} and revoked_at is null
    `;
  }

  return result.length > 0;
}

export async function listCustomers(params: {
  search?: string;
  status?: CustomerStatus | "ALL";
  page?: number;
  pageSize?: number;
}): Promise<{
  items: CustomerSummary[];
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
    items: CustomerSummary[];
  }>>`
    with filtered as (
      select c.*
      from otp.customers c
      where (${status} = 'ALL' or c.status = ${status})
        and (
          ${search} = ''
          or lower(c.username) ilike ${searchPattern} escape '\\'
          or lower(c.customer_code) ilike ${searchPattern} escape '\\'
        )
    ), paged as (
      select
        f.id, f.customer_code, f.username, f.status,
        f.created_at::text, f.updated_at::text,
        (
          select count(*)::int from otp.account_grants g
          where g.customer_id = f.id and g.status = 'ACTIVE'
            and (g.expires_at is null or g.expires_at > now())
        ) as account_count,
        (
          select count(*)::int from otp.customer_devices d
          where d.customer_id = f.id and d.status = 'ACTIVE'
        ) as device_count
      from filtered f
      order by f.created_at desc
      limit ${pageSize} offset ${offset}
    )
    select
      (select count(*)::int from filtered) as total_count,
      coalesce(jsonb_agg(to_jsonb(paged)), '[]'::jsonb) as items
    from paged
  `);

  const result = rows[0] || { total_count: 0, items: [] };

  return {
    items: (result.items as CustomerSummary[]).map((r) => ({
      ...r,
      account_count: Number(r.account_count),
      device_count: Number(r.device_count),
    })),
    total: Number(result.total_count || 0),
    page,
    pageSize,
  };
}

export async function getCustomerDetail(customerId: string): Promise<CustomerDetail | null> {
  const sql = database();
  const [customer] = await sql<Array<{
    id: string;
    customer_code: string;
    username: string;
    status: CustomerStatus;
    created_at: string;
    updated_at: string;
    account_count: number | string;
    device_count: number | string;
  }>>`
    select
      c.id, c.customer_code, c.username, c.status,
      c.created_at::text, c.updated_at::text,
      (
        select count(*)::int from otp.account_grants g
        where g.customer_id = c.id and g.status = 'ACTIVE'
          and (g.expires_at is null or g.expires_at > now())
      ) as account_count,
      (
        select count(*)::int from otp.customer_devices d
        where d.customer_id = c.id and d.status = 'ACTIVE'
      ) as device_count
    from otp.customers c
    where c.id = ${customerId}
    limit 1
  `;

  if (!customer) return null;

  const accounts = await sql<CustomerDetail["accounts"]>`
    select
      g.id as grant_id,
      g.account_id,
      a.email,
      a.label,
      g.status,
      g.assigned_at::text,
      g.expires_at::text
    from otp.account_grants g
    join otp.accounts a on a.id = g.account_id
    where g.customer_id = ${customerId}
    order by g.assigned_at desc
  `;

  const devices = await sql<CustomerDetail["devices"]>`
    select
      d.id,
      d.device_name,
      d.user_agent,
      d.first_seen_at::text,
      d.last_seen_at::text,
      d.revoked_at::text,
      d.status
    from otp.customer_devices d
    where d.customer_id = ${customerId}
    order by d.first_seen_at desc
  `;

  return {
    id: customer.id,
    customer_code: customer.customer_code,
    username: customer.username,
    status: customer.status,
    account_count: Number(customer.account_count),
    device_count: Number(customer.device_count),
    created_at: customer.created_at,
    updated_at: customer.updated_at,
    accounts,
    devices,
  };
}
