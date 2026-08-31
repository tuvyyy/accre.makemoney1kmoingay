begin;

create table private.order_refund_records (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references private.orders(id) on delete restrict,
  order_code_snapshot text not null,
  refund_kind text not null default 'FULL' check (refund_kind = 'FULL'),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'VND' check (currency = 'VND'),
  payment_provider_snapshot text not null,
  external_reference text not null check (char_length(btrim(external_reference)) between 3 and 200),
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  recorded_by uuid references private.admin_users(id) on delete set null,
  recorded_at timestamptz not null default now()
);

create unique index order_refund_records_order_unique_idx
  on private.order_refund_records(order_id);
create unique index order_refund_records_provider_reference_unique_idx
  on private.order_refund_records(payment_provider_snapshot, lower(external_reference));
create index order_refund_records_recorded_idx
  on private.order_refund_records(recorded_at desc, id);

create or replace function private.prevent_order_refund_record_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'order_refund_records is append-only';
end;
$$;

create trigger order_refund_records_append_only
before update or delete on private.order_refund_records
for each row execute function private.prevent_order_refund_record_mutation();

revoke all on table private.order_refund_records from public, anon, authenticated;
grant select, insert on table private.order_refund_records to app_runtime;
alter table private.order_refund_records enable row level security;
create policy app_runtime_read on private.order_refund_records
  for select to app_runtime using (true);
create policy app_runtime_insert on private.order_refund_records
  for insert to app_runtime with check (true);

comment on table private.order_refund_records is
  'Append-only proof of full refunds already sent outside the application; inserting a record never transfers money.';

commit;
