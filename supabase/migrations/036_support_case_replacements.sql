begin;

alter table private.order_fulfillment_records
  add column if not exists delivery_ciphertext bytea,
  add column if not exists delivery_iv bytea,
  add column if not exists delivery_auth_tag bytea,
  add column if not exists delivery_key_version integer;

drop trigger if exists order_fulfillment_records_append_only
on private.order_fulfillment_records;

update private.order_fulfillment_records fulfillment
set delivery_ciphertext = orders.delivery_ciphertext,
    delivery_iv = orders.delivery_iv,
    delivery_auth_tag = orders.delivery_auth_tag,
    delivery_key_version = orders.delivery_key_version
from private.orders orders
where fulfillment.order_id = orders.id
  and fulfillment.record_type = 'ORIGINAL'
  and fulfillment.delivery_ciphertext is null
  and orders.delivery_ciphertext is not null;

create trigger order_fulfillment_records_append_only
before update or delete on private.order_fulfillment_records
for each row execute function private.prevent_fulfillment_record_mutation();

alter table private.order_fulfillment_records
  drop constraint if exists order_fulfillment_records_delivery_shape_check;
alter table private.order_fulfillment_records
  add constraint order_fulfillment_records_delivery_shape_check check (
    (delivery_ciphertext is null and delivery_iv is null
      and delivery_auth_tag is null and delivery_key_version is null)
    or
    (delivery_ciphertext is not null and delivery_iv is not null
      and delivery_auth_tag is not null and delivery_key_version is not null)
  );

alter table private.support_cases drop constraint if exists support_cases_resolution_type_check;
alter table private.support_cases add constraint support_cases_resolution_type_check check (
  resolution_type is null or resolution_type in (
    'GUIDANCE', 'PROVIDER_FIXED', 'REPLACEMENT_REQUIRED', 'REPLACED', 'REFUND_REQUIRED',
    'NO_FAULT_FOUND', 'OUT_OF_WARRANTY', 'CUSTOMER_CANCELLED', 'OTHER'
  )
);

alter table private.support_case_events drop constraint if exists support_case_events_type_check;
alter table private.support_case_events add constraint support_case_events_type_check check (event_type in (
  'CASE_CREATED', 'ELIGIBILITY_EVALUATED', 'ADMIN_ACCEPTED', 'STATUS_CHANGED',
  'CUSTOMER_MESSAGE', 'ADMIN_MESSAGE', 'INTERNAL_NOTE', 'PROVIDER_CONTACTED',
  'PROVIDER_RESPONSE', 'RESOLUTION_RECORDED', 'CASE_REJECTED', 'CASE_CANCELLED',
  'REPLACEMENT_REQUESTED', 'REPLACEMENT_STARTED', 'REPLACEMENT_SUCCEEDED',
  'REPLACEMENT_FAILED_SAFE', 'REPLACEMENT_UNKNOWN'
));

create table private.support_case_replacements (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references private.support_cases(id) on delete restrict,
  order_id uuid not null references private.orders(id) on delete restrict,
  replacement_of_fulfillment_record_id uuid not null references private.order_fulfillment_records(id) on delete restrict,
  sequence_number integer not null check (sequence_number > 0),
  provider_id uuid not null references private.providers(id) on delete restrict,
  provider_product_id uuid not null references private.provider_products(id) on delete restrict,
  provider_code_snapshot text not null,
  provider_name_snapshot text not null,
  provider_product_name_snapshot text not null,
  external_product_id_snapshot text,
  status text not null default 'PENDING' check (status in ('PENDING','PROCESSING','SUCCESS','FAILED_SAFE','UNKNOWN','CANCELLED')),
  idempotency_key text not null unique,
  provider_order_id text,
  cost_price_snapshot numeric(12,2) not null check (cost_price_snapshot >= 0),
  warranty_policy_snapshot text,
  warranty_started_at timestamptz,
  warranty_expires_at timestamptz,
  delivery_ciphertext bytea,
  delivery_iv bytea,
  delivery_auth_tag bytea,
  delivery_key_version integer,
  attempts integer not null default 0,
  last_error_code text,
  last_error_safe text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint support_case_replacements_case_sequence_unique unique (case_id, sequence_number),
  constraint support_case_replacements_delivery_shape check (
    status <> 'SUCCESS' or (
      delivery_ciphertext is not null and delivery_iv is not null
      and delivery_auth_tag is not null and delivery_key_version is not null
      and completed_at is not null
    )
  )
);

create index support_case_replacements_case_idx on private.support_case_replacements(case_id, sequence_number);
create index support_case_replacements_order_idx on private.support_case_replacements(order_id, created_at desc);
create index support_case_replacements_status_idx on private.support_case_replacements(status, updated_at desc);
create unique index support_case_replacements_one_active_idx
  on private.support_case_replacements(case_id)
  where status in ('PENDING', 'PROCESSING', 'UNKNOWN');

create or replace function private.touch_support_case_replacement()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end;
$$;
create trigger support_case_replacements_touch before update on private.support_case_replacements
for each row execute function private.touch_support_case_replacement();

revoke all on table private.support_case_replacements from public, anon, authenticated;
grant select, insert, update on table private.support_case_replacements to app_runtime;
alter table private.support_case_replacements enable row level security;
create policy app_runtime_all on private.support_case_replacements
  for all to app_runtime using (true) with check (true);

comment on table private.support_case_replacements is
  'Idempotent after-sales replacement executions. Delivery payloads are AES-GCM encrypted and never public.';
comment on column private.order_fulfillment_records.delivery_ciphertext is
  'Encrypted immutable delivery snapshot. Never expose through public DTOs.';

commit;
