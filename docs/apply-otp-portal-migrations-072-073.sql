-- Chạy 1 lần trong Supabase SQL Editor (gộp migration 072 + 073, an toàn chạy lại).
-- Tạo cột phone, email_verified_at và bảng xác thực email / OTP portal.
begin;

alter table private.customers add column if not exists phone text;
create unique index if not exists customers_phone_unique_idx on private.customers(phone) where phone is not null;
alter table private.customers add column if not exists email_verified_at timestamptz;
alter table private.customer_sessions add column if not exists remember_me boolean not null default false;

create table if not exists private.otp_access_grants (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references private.customers(id),
  account_id uuid not null references otp.accounts(id),
  status text not null default 'ACTIVE' check (status in ('ACTIVE','REVOKED')),
  assigned_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  unique(customer_id, account_id)
);
create index if not exists otp_access_grants_account_idx on private.otp_access_grants(account_id, status, expires_at);

create table if not exists private.otp_browser_devices (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references private.customers(id),
  token_hash text not null,
  label text,
  first_seen_at timestamptz not null default now(),
  unique(customer_id, token_hash)
);

create table if not exists private.otp_session_details (
  session_id uuid primary key references private.customer_sessions(id),
  device_id uuid not null references private.otp_browser_devices(id),
  browser text not null, os text not null, device_type text not null,
  user_agent text not null, ip_hash text
);

create table if not exists private.otp_access_events (
  id bigint generated always as identity primary key,
  customer_id uuid not null references private.customers(id),
  session_id uuid not null references private.otp_session_details(session_id),
  account_id uuid references otp.accounts(id),
  event_type text not null check (event_type in ('WEB_LOGIN','WEB_LOGOUT','OTP_REQUEST')),
  outcome text not null check (outcome in ('SUCCESS','DENIED','ERROR')),
  reason text,
  occurred_at timestamptz not null default now()
);
create index if not exists otp_access_events_customer_time_idx on private.otp_access_events(customer_id, occurred_at desc, id desc);
create index if not exists otp_access_events_account_time_idx on private.otp_access_events(account_id, occurred_at desc, id desc);
create index if not exists otp_access_events_time_idx on private.otp_access_events(occurred_at desc, id desc);

create table if not exists private.registration_email_challenges (
  token_hash text primary key,
  phone text not null,
  email text not null,
  code_hash text not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  sent_at timestamptz,
  consumed_at timestamptz
);
create index if not exists registration_email_challenges_expiry_idx
  on private.registration_email_challenges(expires_at);

alter table private.otp_access_grants enable row level security;
alter table private.otp_browser_devices enable row level security;
alter table private.otp_session_details enable row level security;
alter table private.otp_access_events enable row level security;
alter table private.registration_email_challenges enable row level security;

do $$
declare role_name text; table_name text;
begin
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('grant select, insert, update on private.otp_access_grants, private.otp_browser_devices, private.otp_session_details, private.otp_access_events to %I', role_name);
      execute format('grant select, insert, update, delete on private.registration_email_challenges to %I', role_name);
      execute format('grant usage, select on sequence private.otp_access_events_id_seq to %I', role_name);
      foreach table_name in array array['otp_access_grants','otp_browser_devices','otp_session_details','otp_access_events'] loop
        execute format('drop policy if exists %I on private.%I', 'portal_' || role_name, table_name);
        execute format('create policy %I on private.%I for all to %I using (true) with check (true)', 'portal_' || role_name, table_name, role_name);
      end loop;
      execute format('drop policy if exists %I on private.registration_email_challenges', 'registration_email_' || role_name);
      execute format('create policy %I on private.registration_email_challenges for all to %I using (true) with check (true)', 'registration_email_' || role_name, role_name);
    end if;
  end loop;
end $$;

create or replace function private.prevent_otp_event_mutation() returns trigger language plpgsql as $$
begin raise exception 'OTP access events are append-only'; end $$;
drop trigger if exists otp_events_append_only on private.otp_access_events;
create trigger otp_events_append_only before update or delete on private.otp_access_events
  for each row execute function private.prevent_otp_event_mutation();

commit;

-- Kiểm tra lại sau khi chạy:
select
  exists(select 1 from information_schema.columns where table_schema='private' and table_name='customers' and column_name='phone') as has_phone_column,
  exists(select 1 from information_schema.columns where table_schema='private' and table_name='customers' and column_name='email_verified_at') as has_email_verified_column,
  to_regclass('private.registration_email_challenges') is not null as has_challenges_table,
  to_regclass('private.otp_access_grants') is not null as has_grants_table;

