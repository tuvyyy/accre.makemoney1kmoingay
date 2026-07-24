begin;

create extension if not exists pgcrypto;
create schema if not exists private;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
    create role app_runtime nologin nosuperuser nocreatedb nocreaterole noinherit;
  end if;
end $$;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to app_runtime;
grant usage on schema public to app_runtime;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'orders', 'customers', 'admin_users', 'payment_events', 'order_events',
    'api_logs', 'fulfillment_jobs', 'providers', 'provider_products', 'settings'
  ]
  loop
    if to_regclass(format('public.%I', table_name)) is not null then
      execute format('alter table public.%I set schema private', table_name);
    end if;
  end loop;
end $$;

alter table private.customers
  add column if not exists email text,
  add column if not exists password_hash text,
  add column if not exists password_changed_at timestamptz,
  add column if not exists is_active boolean not null default true;

create unique index if not exists customers_email_unique_idx
on private.customers(lower(email)) where email is not null;

alter table private.admin_users
  add column if not exists totp_secret_ciphertext bytea,
  add column if not exists totp_secret_iv bytea,
  add column if not exists totp_secret_auth_tag bytea,
  add column if not exists totp_key_version smallint,
  add column if not exists mfa_enabled boolean not null default false,
  add column if not exists password_changed_at timestamptz,
  add column if not exists session_version integer not null default 1;

alter table private.providers
  add column if not exists consecutive_failures integer not null default 0,
  add column if not exists circuit_open_until timestamptz,
  add column if not exists health_status text not null default 'UNKNOWN',
  add column if not exists balance_status text not null default 'UNKNOWN';

create table if not exists private.customer_sessions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references private.customers(id) on delete cascade,
  token_hash text not null unique,
  csrf_token_hash text not null,
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  absolute_expires_at timestamptz not null,
  ip_hash text,
  user_agent_hash text,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists private.admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references private.admin_users(id) on delete cascade,
  token_hash text not null unique,
  csrf_token_hash text not null,
  mfa_verified_at timestamptz,
  authenticated_at timestamptz not null default now(),
  last_reauthenticated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  absolute_expires_at timestamptz not null,
  session_version integer not null,
  ip_hash text,
  user_agent_hash text,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists customer_sessions_customer_idx on private.customer_sessions(customer_id);
create index if not exists admin_sessions_admin_idx on private.admin_sessions(admin_user_id);

create table if not exists private.order_access_tokens (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references private.orders(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists order_access_tokens_order_idx
on private.order_access_tokens(order_id);

create table if not exists private.audit_logs (
  id bigint generated always as identity primary key,
  event_type text not null,
  actor_type text not null,
  actor_id uuid,
  order_id uuid references private.orders(id) on delete set null,
  outcome text not null,
  ip_hash text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function private.prevent_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'audit_logs is append-only';
end;
$$;

drop trigger if exists audit_logs_append_only on private.audit_logs;
create trigger audit_logs_append_only
before update or delete on private.audit_logs
for each row execute function private.prevent_audit_mutation();

create table if not exists private.rate_limits (
  scope text not null,
  subject_hash text not null,
  window_started_at timestamptz not null,
  attempts integer not null default 1,
  blocked_until timestamptz,
  primary key (scope, subject_hash)
);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'private' and table_name = 'orders' and column_name = 'delivery_data'
  ) and exists (select 1 from private.orders where delivery_data is not null) then
    raise exception using
      message = 'V2 migration stopped: encrypt existing orders.delivery_data before applying migration 015',
      hint = 'Use the one-time application encryption procedure documented in production-security-checklist.md';
  end if;
end $$;

alter table private.orders
  add column if not exists delivery_ciphertext bytea,
  add column if not exists delivery_iv bytea,
  add column if not exists delivery_auth_tag bytea,
  add column if not exists delivery_key_version smallint;

alter table private.orders drop column if exists delivery_data;

alter table private.payment_events add column if not exists payos_order_code bigint;
create unique index if not exists payment_events_provider_transaction_unique_idx
on private.payment_events(provider_code, transaction_id) where transaction_id is not null;
create unique index if not exists payment_events_payos_order_code_matched_unique_idx
on private.payment_events(payos_order_code)
where payos_order_code is not null and status = 'MATCHED';

alter table private.fulfillment_jobs
  add column if not exists idempotency_key text,
  add column if not exists provider_order_id text,
  add column if not exists request_started_at timestamptz,
  add column if not exists response_received_at timestamptz,
  add column if not exists last_error_code text,
  add column if not exists last_error_safe text,
  add column if not exists next_attempt_at timestamptz;

update private.fulfillment_jobs
set idempotency_key = coalesce(idempotency_key, 'fulfillment:' || order_id::text)
where idempotency_key is null;

update private.fulfillment_jobs set status = 'FAILED_SAFE' where status = 'FAILED';
alter table private.fulfillment_jobs alter column idempotency_key set not null;
create unique index if not exists fulfillment_jobs_idempotency_key_unique_idx
on private.fulfillment_jobs(idempotency_key);
drop index if exists private.fulfillment_jobs_one_active_per_order;
create unique index fulfillment_jobs_one_active_per_order
on private.fulfillment_jobs(order_id)
where status in ('PENDING', 'PROCESSING', 'SUCCESS', 'UNKNOWN');

alter table private.fulfillment_jobs drop constraint if exists fulfillment_jobs_status_check;
alter table private.fulfillment_jobs add constraint fulfillment_jobs_status_check
check (status in ('PENDING', 'PROCESSING', 'SUCCESS', 'FAILED_SAFE', 'UNKNOWN', 'CANCELLED'));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'orders', 'customers', 'customer_sessions', 'admin_users', 'admin_sessions',
    'order_access_tokens', 'payment_events', 'order_events', 'api_logs',
    'audit_logs', 'rate_limits', 'fulfillment_jobs', 'providers',
    'provider_products', 'settings'
  ]
  loop
    execute format('revoke all on table private.%I from public, anon, authenticated', table_name);
    execute format('grant select, insert, update, delete on table private.%I to app_runtime', table_name);
    execute format('alter table private.%I enable row level security', table_name);
    execute format('drop policy if exists app_runtime_all on private.%I', table_name);
    execute format('create policy app_runtime_all on private.%I for all to app_runtime using (true) with check (true)', table_name);
  end loop;
end $$;

revoke all on all sequences in schema private from public, anon, authenticated;
grant usage, select on all sequences in schema private to app_runtime;

alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke all on tables from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private grant select, insert, update, delete on tables to app_runtime;
alter default privileges in schema private grant usage, select on sequences to app_runtime;

revoke all on public.shop_products from anon, authenticated;
revoke all on public.products from anon, authenticated;
grant select, insert, update, delete on public.shop_products to app_runtime;
alter table public.shop_products enable row level security;
drop policy if exists app_runtime_all on public.shop_products;
create policy app_runtime_all on public.shop_products for all to app_runtime using (true) with check (true);
drop view if exists public.public_shop_products;

commit;
