begin;

alter table private.providers
  add column if not exists archived_at timestamptz;

alter table private.provider_products
  add column if not exists archived_at timestamptz;

create or replace function private.enforce_archived_source_state()
returns trigger
language plpgsql
as $$
begin
  if new.archived_at is not null then
    new.is_active := false;
  end if;
  return new;
end;
$$;

drop trigger if exists providers_enforce_archived_state on private.providers;
create trigger providers_enforce_archived_state
before insert or update of archived_at, is_active on private.providers
for each row execute function private.enforce_archived_source_state();

drop trigger if exists provider_products_enforce_archived_state on private.provider_products;
create trigger provider_products_enforce_archived_state
before insert or update of archived_at, is_active on private.provider_products
for each row execute function private.enforce_archived_source_state();

create or replace function private.audit_source_archive()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
begin
  if old.archived_at is null and new.archived_at is not null then
    if tg_table_name = 'providers' then
      insert into private.audit_logs (
        event_type, actor_type, outcome, entity_type, entity_id, metadata
      ) values (
        'PROVIDER_ARCHIVED', 'SYSTEM', 'SUCCESS', 'PROVIDER', new.id::text,
        jsonb_build_object(
          'providerCode', new.code,
          'providerName', new.name,
          'archivedAt', new.archived_at,
          'recordedBy', 'DATABASE_TRIGGER'
        )
      );
    else
      insert into private.audit_logs (
        event_type, actor_type, outcome, entity_type, entity_id, metadata
      ) values (
        'PROVIDER_PRODUCT_ARCHIVED', 'SYSTEM', 'SUCCESS', 'PROVIDER_PRODUCT', new.id::text,
        jsonb_build_object(
          'providerId', new.provider_id,
          'productName', new.name,
          'archivedAt', new.archived_at,
          'recordedBy', 'DATABASE_TRIGGER'
        )
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists providers_audit_archive on private.providers;
create trigger providers_audit_archive
after update of archived_at on private.providers
for each row execute function private.audit_source_archive();

drop trigger if exists provider_products_audit_archive on private.provider_products;
create trigger provider_products_audit_archive
after update of archived_at on private.provider_products
for each row execute function private.audit_source_archive();

alter table private.orders
  add column if not exists delivered_at timestamptz,
  add column if not exists warranty_started_at timestamptz,
  add column if not exists warranty_expires_at timestamptz;

create table if not exists private.provider_support_contacts (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references private.providers(id) on delete restrict,
  label text not null,
  channel text not null,
  value text,
  url text,
  note text,
  is_primary boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint provider_support_contacts_channel_check
    check (channel in ('ZALO', 'TELEGRAM', 'WEBSITE', 'FACEBOOK', 'EMAIL', 'OTHER')),
  constraint provider_support_contacts_destination_check
    check (nullif(btrim(value), '') is not null or nullif(btrim(url), '') is not null)
);

create unique index if not exists provider_support_contacts_one_primary_idx
  on private.provider_support_contacts(provider_id)
  where is_primary and is_active;

create index if not exists provider_support_contacts_provider_idx
  on private.provider_support_contacts(provider_id, is_active);

create or replace function private.touch_provider_support_contact()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists provider_support_contacts_touch_updated_at
  on private.provider_support_contacts;
create trigger provider_support_contacts_touch_updated_at
before update on private.provider_support_contacts
for each row execute function private.touch_provider_support_contact();

create table if not exists private.order_fulfillment_records (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references private.orders(id) on delete restrict,
  order_code text not null,
  record_type text not null,
  replacement_of_id uuid references private.order_fulfillment_records(id) on delete restrict,
  shop_product_id_snapshot uuid,
  shop_product_name_snapshot text not null,
  provider_id uuid references private.providers(id) on delete restrict,
  provider_code_snapshot text,
  provider_name_snapshot text,
  provider_product_id uuid references private.provider_products(id) on delete restrict,
  external_product_id_snapshot text,
  provider_product_name_snapshot text,
  provider_order_id text,
  cost_price_snapshot numeric(12,2) not null,
  sell_price_snapshot numeric(12,2) not null,
  warranty_policy_snapshot text,
  delivered_at timestamptz not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint order_fulfillment_records_type_check
    check (record_type in ('ORIGINAL', 'REPLACEMENT')),
  constraint order_fulfillment_records_replacement_check
    check (
      (record_type = 'ORIGINAL' and replacement_of_id is null)
      or (record_type = 'REPLACEMENT' and replacement_of_id is not null)
    )
);

create unique index if not exists order_fulfillment_records_one_original_idx
  on private.order_fulfillment_records(order_id)
  where record_type = 'ORIGINAL';
create index if not exists order_fulfillment_records_order_code_idx
  on private.order_fulfillment_records(order_code);
create index if not exists order_fulfillment_records_provider_idx
  on private.order_fulfillment_records(provider_id)
  where provider_id is not null;
create index if not exists order_fulfillment_records_provider_order_idx
  on private.order_fulfillment_records(provider_order_id)
  where provider_order_id is not null;
create index if not exists order_fulfillment_records_delivered_idx
  on private.order_fulfillment_records(delivered_at desc);
create index if not exists order_fulfillment_records_type_delivered_idx
  on private.order_fulfillment_records(record_type, delivered_at desc);

create or replace function private.apply_order_delivery_window()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
declare
  is_first_delivery boolean := false;
begin
  if tg_op = 'UPDATE' and old.delivered_at is not null and (
    new.delivered_at is distinct from old.delivered_at
    or new.warranty_started_at is distinct from old.warranty_started_at
    or new.warranty_expires_at is distinct from old.warranty_expires_at
    or new.warranty_policy_snapshot is distinct from old.warranty_policy_snapshot
    or new.provider_id is distinct from old.provider_id
    or new.provider_product_id is distinct from old.provider_product_id
    or new.shop_product_id is distinct from old.shop_product_id
    or new.external_product_id is distinct from old.external_product_id
  ) then
    raise exception 'order delivery, warranty, and source snapshots are immutable after delivery';
  end if;

  if new.status = 'DA_GIAO_HANG' then
    if tg_op = 'INSERT' then
      is_first_delivery := true;
    elsif old.status is distinct from 'DA_GIAO_HANG' then
      is_first_delivery := true;
    end if;
  end if;

  if is_first_delivery then
    new.delivered_at := coalesce(new.delivered_at, now());
    new.warranty_started_at := new.delivered_at;
    new.warranty_expires_at := case new.warranty_policy_snapshot
      when 'Không bảo hành' then new.delivered_at
      when 'Bảo hành 12h' then new.delivered_at + interval '12 hours'
      when 'Bảo hành 24h' then new.delivered_at + interval '24 hours'
      when 'Bảo hành 48h' then new.delivered_at + interval '48 hours'
      when 'Bảo hành 3 ngày' then new.delivered_at + interval '3 days'
      when 'Bảo hành 7 ngày' then new.delivered_at + interval '7 days'
      when 'Bảo hành 12 ngày' then new.delivered_at + interval '12 days'
      when 'Bảo hành 15 ngày' then new.delivered_at + interval '15 days'
      when 'Bảo hành 2 tháng' then new.delivered_at + interval '60 days'
      when 'Bảo hành 3 tháng' then new.delivered_at + interval '90 days'
      when 'Bảo hành 4 tháng' then new.delivered_at + interval '120 days'
      else null
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_delivery_window on private.orders;
create trigger orders_delivery_window
before insert or update on private.orders
for each row execute function private.apply_order_delivery_window();

create or replace function private.prevent_fulfillment_record_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'order_fulfillment_records is append-only';
end;
$$;

drop trigger if exists order_fulfillment_records_append_only on private.order_fulfillment_records;
create trigger order_fulfillment_records_append_only
before update or delete on private.order_fulfillment_records
for each row execute function private.prevent_fulfillment_record_mutation();

create or replace function private.prevent_provider_history_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'provider history must be archived, not deleted';
end;
$$;

drop trigger if exists providers_archive_only on private.providers;
create trigger providers_archive_only
before delete on private.providers
for each row execute function private.prevent_provider_history_delete();

drop trigger if exists provider_products_archive_only on private.provider_products;
create trigger provider_products_archive_only
before delete on private.provider_products
for each row execute function private.prevent_provider_history_delete();

-- Use only a real delivery event as the historical delivery timestamp. updated_at is
-- deliberately excluded because later admin edits must not start a warranty window.
with delivery_events as (
  select order_id, min(created_at) as delivered_at
  from private.order_events
  where new_status = 'DA_GIAO_HANG'
     or action in ('FULFILLMENT_SUCCESS', 'MANUAL_DELIVERY_COMPLETED')
  group by order_id
)
update private.orders orders
set delivered_at = delivery_events.delivered_at,
    warranty_started_at = delivery_events.delivered_at,
    warranty_expires_at = case orders.warranty_policy_snapshot
      when 'Không bảo hành' then delivery_events.delivered_at
      when 'Bảo hành 12h' then delivery_events.delivered_at + interval '12 hours'
      when 'Bảo hành 24h' then delivery_events.delivered_at + interval '24 hours'
      when 'Bảo hành 48h' then delivery_events.delivered_at + interval '48 hours'
      when 'Bảo hành 3 ngày' then delivery_events.delivered_at + interval '3 days'
      when 'Bảo hành 7 ngày' then delivery_events.delivered_at + interval '7 days'
      when 'Bảo hành 12 ngày' then delivery_events.delivered_at + interval '12 days'
      when 'Bảo hành 15 ngày' then delivery_events.delivered_at + interval '15 days'
      when 'Bảo hành 2 tháng' then delivery_events.delivered_at + interval '60 days'
      when 'Bảo hành 3 tháng' then delivery_events.delivered_at + interval '90 days'
      when 'Bảo hành 4 tháng' then delivery_events.delivered_at + interval '120 days'
      else null
    end
from delivery_events
where orders.id = delivery_events.order_id
  and orders.status = 'DA_GIAO_HANG'
  and orders.delivered_at is null;

insert into private.order_fulfillment_records (
  order_id, order_code, record_type,
  shop_product_id_snapshot, shop_product_name_snapshot,
  provider_id, provider_code_snapshot, provider_name_snapshot,
  provider_product_id, external_product_id_snapshot, provider_product_name_snapshot,
  provider_order_id, cost_price_snapshot, sell_price_snapshot,
  warranty_policy_snapshot, delivered_at, metadata
)
select
  orders.id, orders.order_code, 'ORIGINAL',
  orders.shop_product_id, orders.product_name,
  orders.provider_id, provider.code, provider.name,
  orders.provider_product_id, orders.external_product_id, provider_product.name,
  coalesce(successful_job.provider_order_id, successful_event.provider_order_id, successful_audit.provider_order_id),
  orders.cost_price, orders.sell_price,
  orders.warranty_policy_snapshot, orders.delivered_at,
  jsonb_build_object(
    'backfilled', true,
    'sourceConfidence', 'PARTIAL',
    'historicalSourceLossPossible', orders.provider_id is null,
    'providerOrderIdRecoveredFromEvent',
      successful_job.provider_order_id is null and successful_event.provider_order_id is not null,
    'providerOrderIdRecoveredFromAudit',
      successful_job.provider_order_id is null
      and successful_event.provider_order_id is null
      and successful_audit.provider_order_id is not null
  )
from private.orders orders
left join private.providers provider on provider.id = orders.provider_id
left join private.provider_products provider_product on provider_product.id = orders.provider_product_id
left join lateral (
  select job.provider_order_id
  from private.fulfillment_jobs job
  where job.order_id = orders.id and job.status = 'SUCCESS'
  order by job.response_received_at desc nulls last, job.created_at desc
  limit 1
) successful_job on true
left join lateral (
  select nullif(event.metadata->>'providerOrderId', '') as provider_order_id
  from private.order_events event
  where event.order_id = orders.id
    and event.action = 'FULFILLMENT_SUCCESS'
    and nullif(event.metadata->>'providerOrderId', '') is not null
  order by event.created_at desc
  limit 1
) successful_event on true
left join lateral (
  select nullif(audit.metadata->>'providerOrderId', '') as provider_order_id
  from private.audit_logs audit
  where audit.order_id = orders.id
    and audit.event_type = 'FULFILLMENT_SUCCESS'
    and audit.outcome = 'SUCCESS'
    and nullif(audit.metadata->>'providerOrderId', '') is not null
  order by audit.created_at desc
  limit 1
) successful_audit on true
where orders.status = 'DA_GIAO_HANG'
  and orders.delivered_at is not null
on conflict (order_id) where record_type = 'ORIGINAL' do nothing;

revoke all on table private.order_fulfillment_records from public, anon, authenticated;
grant select, insert on table private.order_fulfillment_records to app_runtime;
alter table private.order_fulfillment_records enable row level security;
drop policy if exists app_runtime_read on private.order_fulfillment_records;
create policy app_runtime_read on private.order_fulfillment_records
  for select to app_runtime using (true);
drop policy if exists app_runtime_insert on private.order_fulfillment_records;
create policy app_runtime_insert on private.order_fulfillment_records
  for insert to app_runtime with check (true);

revoke all on table private.provider_support_contacts from public, anon, authenticated;
grant select, insert, update, delete on table private.provider_support_contacts to app_runtime;
alter table private.provider_support_contacts enable row level security;
drop policy if exists app_runtime_all on private.provider_support_contacts;
create policy app_runtime_all on private.provider_support_contacts
  for all to app_runtime using (true) with check (true);

comment on table private.order_fulfillment_records is
  'Append-only snapshots of the actual source used for each customer delivery.';
comment on column private.orders.delivered_at is
  'First verified delivery time; immutable once set and the source of warranty timing.';

commit;
