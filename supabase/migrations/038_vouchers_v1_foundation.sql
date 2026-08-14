begin;

create table private.vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  code_normalized text not null unique,
  discount_type text not null,
  discount_value numeric(14,4) not null,
  max_discount_amount numeric(14,0),
  min_order_amount numeric(14,0) not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit_total integer,
  usage_limit_per_customer integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vouchers_code_normalized_check check (
    code_normalized = upper(btrim(code))
    and code_normalized ~ '^[A-Z0-9_-]{3,32}$'
  ),
  constraint vouchers_discount_type_check check (discount_type in ('FIXED', 'PERCENT')),
  constraint vouchers_discount_value_check check (
    (discount_type = 'FIXED' and discount_value > 0 and discount_value = trunc(discount_value))
    or (discount_type = 'PERCENT' and discount_value > 0 and discount_value <= 100)
  ),
  constraint vouchers_max_discount_check check (
    max_discount_amount is null or max_discount_amount >= 0
  ),
  constraint vouchers_min_order_check check (min_order_amount >= 0),
  constraint vouchers_total_limit_check check (
    usage_limit_total is null or usage_limit_total > 0
  ),
  constraint vouchers_customer_limit_check check (
    usage_limit_per_customer is null or usage_limit_per_customer > 0
  ),
  constraint vouchers_time_window_check check (
    starts_at is null or ends_at is null or ends_at > starts_at
  )
);

create table private.voucher_redemptions (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references private.vouchers(id) on delete restrict,
  order_id uuid references private.orders(id) on delete set null,
  customer_id uuid references private.customers(id) on delete set null,
  identity_hash text,
  status text not null,
  discount_amount numeric(14,0) not null,
  reserved_at timestamptz not null default now(),
  redeemed_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint voucher_redemptions_status_check check (
    status in ('RESERVED', 'REDEEMED', 'RELEASED')
  ),
  constraint voucher_redemptions_discount_check check (discount_amount >= 0),
  constraint voucher_redemptions_identity_check check (
    customer_id is null or identity_hash is null
  ),
  constraint voucher_redemptions_identity_hash_check check (
    identity_hash is null or identity_hash ~ '^[0-9a-f]{64}$'
  ),
  constraint voucher_redemptions_timestamps_check check (
    (status = 'RESERVED' and redeemed_at is null and released_at is null)
    or (status = 'REDEEMED' and redeemed_at is not null and released_at is null)
    or (status = 'RELEASED' and released_at is not null and redeemed_at is null)
  )
);

create unique index voucher_redemptions_order_unique_idx
  on private.voucher_redemptions(order_id)
  where order_id is not null;

create index voucher_redemptions_voucher_status_idx
  on private.voucher_redemptions(voucher_id, status);

create index voucher_redemptions_voucher_customer_status_idx
  on private.voucher_redemptions(voucher_id, customer_id, status)
  where customer_id is not null;

create index voucher_redemptions_voucher_identity_status_idx
  on private.voucher_redemptions(voucher_id, identity_hash, status)
  where identity_hash is not null;

create or replace function private.touch_voucher_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger vouchers_touch_updated_at
before update on private.vouchers
for each row execute function private.touch_voucher_updated_at();

create trigger voucher_redemptions_touch_updated_at
before update on private.voucher_redemptions
for each row execute function private.touch_voucher_updated_at();

revoke all on table private.vouchers from public, anon, authenticated;
revoke all on table private.voucher_redemptions from public, anon, authenticated;
grant select, insert, update on table private.vouchers to app_runtime;
grant select, insert, update on table private.voucher_redemptions to app_runtime;

alter table private.vouchers enable row level security;
alter table private.voucher_redemptions enable row level security;

create policy app_runtime_all on private.vouchers
  for all to app_runtime using (true) with check (true);

create policy app_runtime_all on private.voucher_redemptions
  for all to app_runtime using (true) with check (true);

comment on table private.vouchers is
  'Voucher V1 definitions. Usage is derived from redemption records, never a mutable counter.';
comment on table private.voucher_redemptions is
  'Transaction-serialized voucher reservations and their terminal redemption state.';

commit;
