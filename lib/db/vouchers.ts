import "server-only";

import type { Sql } from "postgres";
import {
  type DatabaseTransaction,
  withDatabaseReadRetry,
} from "@/lib/database";
import type {
  AdminVoucherInput,
  AdminVoucherPage,
  AdminVoucherRow,
  AdminVoucherStatus,
  Voucher,
  VoucherRedemption,
  VoucherUsageSnapshot,
} from "@/types";

type VoucherSql = Sql | DatabaseTransaction;

type VoucherDbRow = Omit<
  Voucher,
  "discount_value" | "max_discount_amount" | "min_order_amount"
> & {
  discount_value: number | string;
  max_discount_amount: number | string | null;
  min_order_amount: number | string;
};

type VoucherRedemptionDbRow = Omit<VoucherRedemption, "discount_amount"> & {
  discount_amount: number | string;
};

type AdminVoucherDbRow = VoucherDbRow & {
  redeemed_count: number | string;
  reserved_count: number | string;
  derived_status: AdminVoucherStatus;
  total_count: number | string;
};

function mapVoucher(row: VoucherDbRow): Voucher {
  return {
    ...row,
    discount_value: Number(row.discount_value),
    max_discount_amount:
      row.max_discount_amount === null ? null : Number(row.max_discount_amount),
    min_order_amount: Number(row.min_order_amount),
  };
}

function mapRedemption(row: VoucherRedemptionDbRow): VoucherRedemption {
  return { ...row, discount_amount: Number(row.discount_amount) };
}

function mapAdminVoucher(row: AdminVoucherDbRow): AdminVoucherRow {
  const {
    redeemed_count,
    reserved_count,
    derived_status,
    total_count: _totalCount,
    ...voucherRow
  } = row;
  void _totalCount;
  return {
    ...mapVoucher(voucherRow),
    redeemed_count: Number(redeemed_count),
    reserved_count: Number(reserved_count),
    status: derived_status,
  };
}

export async function getAdminVouchersPage(input: {
  page: number;
  pageSize: number;
  query?: string;
  status?: AdminVoucherStatus | "ALL";
}): Promise<AdminVoucherPage> {
  const page = Math.max(1, input.page);
  const pageSize = Math.min(40, Math.max(1, input.pageSize));
  const query = input.query?.trim().slice(0, 64) ?? "";
  const status = input.status ?? "RUNNING";
  const offset = (page - 1) * pageSize;
  const rows = await withDatabaseReadRetry((sql) => sql<AdminVoucherDbRow[]>`
    with usage as (
      select voucher_id,
        count(*) filter (where status = 'REDEEMED')::int as redeemed_count,
        count(*) filter (where status = 'RESERVED')::int as reserved_count
      from private.voucher_redemptions
      group by voucher_id
    ), voucher_rows as (
      select voucher.*,
        coalesce(usage.redeemed_count, 0)::int as redeemed_count,
        coalesce(usage.reserved_count, 0)::int as reserved_count,
        case
          when not voucher.is_active then 'DISABLED'
          when voucher.starts_at is not null and voucher.starts_at > now() then 'UPCOMING'
          when voucher.ends_at is not null and voucher.ends_at <= now() then 'EXPIRED'
          when voucher.usage_limit_total is not null
            and coalesce(usage.redeemed_count, 0) + coalesce(usage.reserved_count, 0)
              >= voucher.usage_limit_total then 'EXHAUSTED'
          else 'RUNNING'
        end::text as derived_status
      from private.vouchers voucher
      left join usage on usage.voucher_id = voucher.id
    )
    select voucher_rows.*, count(*) over()::int as total_count
    from voucher_rows
    where (${query} = '' or voucher_rows.code_normalized ilike ${`%${query}%`})
      and (${status} = 'ALL' or voucher_rows.derived_status = ${status})
    order by voucher_rows.created_at desc, voucher_rows.id desc
    limit ${pageSize} offset ${offset}
  `);
  const total = Number(rows[0]?.total_count ?? 0);
  return {
    items: rows.map(mapAdminVoucher),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function lockAdminVoucherById(tx: DatabaseTransaction, id: string) {
  const rows = await tx<VoucherDbRow[]>`
    select * from private.vouchers where id = ${id}::uuid limit 1 for update
  `;
  return rows[0] ? mapVoucher(rows[0]) : null;
}

export async function getVoucherStatusCounts(tx: DatabaseTransaction, voucherId: string) {
  const [row] = await tx<Array<{ redeemed_count: number; reserved_count: number }>>`
    select
      count(*) filter (where status = 'REDEEMED')::int as redeemed_count,
      count(*) filter (where status = 'RESERVED')::int as reserved_count
    from private.voucher_redemptions where voucher_id = ${voucherId}::uuid
  `;
  return {
    redeemedCount: Number(row?.redeemed_count ?? 0),
    reservedCount: Number(row?.reserved_count ?? 0),
  };
}

export async function insertAdminVoucher(tx: DatabaseTransaction, input: AdminVoucherInput) {
  const [row] = await tx<VoucherDbRow[]>`
    insert into private.vouchers (
      code, code_normalized, discount_type, discount_value,
      max_discount_amount, min_order_amount, starts_at, ends_at,
      usage_limit_total, usage_limit_per_customer, is_active
    ) values (
      ${input.code}, ${input.code}, ${input.discount_type}, ${input.discount_value},
      ${input.max_discount_amount}, ${input.min_order_amount}, ${input.starts_at},
      ${input.ends_at}, ${input.usage_limit_total},
      ${input.usage_limit_per_customer}, ${input.is_active}
    ) returning *
  `;
  return mapVoucher(row);
}

export async function updateAdminVoucher(
  tx: DatabaseTransaction,
  id: string,
  input: AdminVoucherInput,
) {
  const [row] = await tx<VoucherDbRow[]>`
    update private.vouchers set
      code = ${input.code}, code_normalized = ${input.code},
      discount_type = ${input.discount_type}, discount_value = ${input.discount_value},
      max_discount_amount = ${input.max_discount_amount},
      min_order_amount = ${input.min_order_amount}, starts_at = ${input.starts_at},
      ends_at = ${input.ends_at}, usage_limit_total = ${input.usage_limit_total},
      usage_limit_per_customer = ${input.usage_limit_per_customer},
      is_active = ${input.is_active}
    where id = ${id}::uuid
    returning *
  `;
  return row ? mapVoucher(row) : null;
}

export async function findVoucherByNormalizedCode(codeNormalized: string) {
  const rows = await withDatabaseReadRetry(
    (sql) => sql<VoucherDbRow[]>`
      select * from private.vouchers
      where code_normalized = ${codeNormalized}
      limit 1
    `,
  );
  return rows[0] ? mapVoucher(rows[0]) : null;
}

export async function lockVoucherByNormalizedCode(
  tx: DatabaseTransaction,
  codeNormalized: string,
) {
  const rows = await tx<VoucherDbRow[]>`
    select * from private.vouchers
    where code_normalized = ${codeNormalized}
    limit 1
    for update
  `;
  return rows[0] ? mapVoucher(rows[0]) : null;
}

export async function getVoucherUsage(
  sql: VoucherSql,
  input: {
    voucherId: string;
    customerId?: string | null;
    identityHash?: string | null;
  },
): Promise<VoucherUsageSnapshot> {
  const [row] = await sql<
    Array<{ total_usage: number; customer_usage: number }>
  >`
    select
      count(*) filter (where status in ('RESERVED', 'REDEEMED'))::int as total_usage,
      count(*) filter (
        where status in ('RESERVED', 'REDEEMED')
          and (
            (${input.customerId ?? null}::uuid is not null
              and customer_id = ${input.customerId ?? null}::uuid)
            or (${input.customerId ?? null}::uuid is null
              and ${input.identityHash ?? null}::text is not null
              and identity_hash = ${input.identityHash ?? null})
          )
      )::int as customer_usage
    from private.voucher_redemptions
    where voucher_id = ${input.voucherId}
  `;
  return {
    totalUsage: Number(row?.total_usage ?? 0),
    customerUsage: Number(row?.customer_usage ?? 0),
  };
}

export async function insertVoucherReservation(
  tx: DatabaseTransaction,
  input: {
    voucherId: string;
    customerId?: string | null;
    identityHash?: string | null;
    discountAmount: number;
  },
) {
  const [row] = await tx<VoucherRedemptionDbRow[]>`
    insert into private.voucher_redemptions (
      voucher_id, customer_id, identity_hash, status, discount_amount
    ) values (
      ${input.voucherId}, ${input.customerId ?? null},
      ${input.customerId ? null : (input.identityHash ?? null)},
      'RESERVED', ${input.discountAmount}
    )
    returning *
  `;
  return mapRedemption(row);
}

export async function lockVoucherRedemption(
  tx: DatabaseTransaction,
  reservationId: string,
) {
  const rows = await tx<VoucherRedemptionDbRow[]>`
    select * from private.voucher_redemptions
    where id = ${reservationId}
    limit 1
    for update
  `;
  return rows[0] ? mapRedemption(rows[0]) : null;
}

export async function lockVoucherRedemptionByOrderId(
  tx: DatabaseTransaction,
  orderId: string,
) {
  const rows = await tx<VoucherRedemptionDbRow[]>`
    select * from private.voucher_redemptions
    where order_id = ${orderId}
    limit 1
    for update
  `;
  return rows[0] ? mapRedemption(rows[0]) : null;
}

export async function linkVoucherReservationToOrder(
  tx: DatabaseTransaction,
  reservationId: string,
  orderId: string,
) {
  const [row] = await tx<VoucherRedemptionDbRow[]>`
    update private.voucher_redemptions
    set order_id = ${orderId}::uuid
    where id = ${reservationId}
      and status = 'RESERVED'
      and (order_id is null or order_id = ${orderId}::uuid)
    returning *
  `;
  return row ? mapRedemption(row) : null;
}

export async function markVoucherRedemptionRedeemed(
  tx: DatabaseTransaction,
  reservationId: string,
  orderId: string,
) {
  const [row] = await tx<VoucherRedemptionDbRow[]>`
    update private.voucher_redemptions
    set status = 'REDEEMED',
        order_id = coalesce(order_id, ${orderId}::uuid),
        redeemed_at = coalesce(redeemed_at, now()),
        released_at = null
    where id = ${reservationId} and status = 'RESERVED'
    returning *
  `;
  return row ? mapRedemption(row) : null;
}

export async function markVoucherRedemptionReleased(
  tx: DatabaseTransaction,
  reservationId: string,
) {
  const [row] = await tx<VoucherRedemptionDbRow[]>`
    update private.voucher_redemptions
    set status = 'RELEASED', released_at = coalesce(released_at, now()),
        redeemed_at = null
    where id = ${reservationId} and status = 'RESERVED'
    returning *
  `;
  return row ? mapRedemption(row) : null;
}
