-- Repair missing customer approval + OTP portal + registration schema.
-- Run the WHOLE file in Supabase SQL Editor as the database owner.
-- One transaction: any error rolls back this repair.
-- Never overwrites passwords, MFA, OTP secrets or existing approval decisions.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '60s';

-- Serialize concurrent copies of this repair, including the one-time backfill.
select pg_advisory_xact_lock(74260728);
do $$
declare missing_approval boolean;
begin
  if to_regclass('private.customers') is null
     or to_regclass('private.customer_sessions') is null
     or to_regclass('private.admin_users') is null
     or to_regclass('otp.accounts') is null then
    raise exception 'Base application tables are missing; repair cancelled';
  end if;
  -- Old deployments treated active password accounts as approved. Preserve
  -- that effective access ONLY when introducing the approval column.
  missing_approval := not exists (
    select 1 from information_schema.columns
    where table_schema='private' and table_name='customers'
      and column_name='approval_status'
  );
  alter table private.customers
    add column if not exists approval_status text not null default 'PENDING',
    add column if not exists approved_at timestamptz,
    add column if not exists approved_by uuid references private.admin_users(id) on delete set null,
    add column if not exists rejected_at timestamptz;
  if missing_approval then
    update private.customers
      set approval_status='APPROVED', approved_at=coalesce(created_at,now())
      where password_hash is not null and is_active=true;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid='private.customers'::regclass
      and conname='customers_approval_status_check'
  ) then
    alter table private.customers add constraint customers_approval_status_check
      check (approval_status in ('PENDING','APPROVED','REJECTED'));
  end if;
end $$;
create index if not exists customers_approval_queue_idx
  on private.customers(approval_status,created_at desc);

-- Additive migration. Apply to the isolated test database first. Enabling the
-- portal is a separate deployment choice: OTP_CUSTOMER_PORTAL_ENABLED=true.

alter table private.customers add column if not exists phone text;
create unique index if not exists customers_phone_unique_idx on private.customers(phone) where phone is not null;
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

-- Runtime access follows this project's server-only private-schema pattern.
do $$
declare role_name text; table_name text;
begin
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('grant select, insert, update on private.otp_access_grants, private.otp_browser_devices, private.otp_session_details, private.otp_access_events to %I', role_name);
      execute format('grant usage, select on sequence private.otp_access_events_id_seq to %I', role_name);
      foreach table_name in array array['otp_access_grants','otp_browser_devices','otp_session_details','otp_access_events'] loop
        execute format('drop policy if exists %I on private.%I', 'portal_' || role_name, table_name);
        execute format('create policy %I on private.%I for all to %I using (true) with check (true)', 'portal_' || role_name, table_name, role_name);
      end loop;
    end if;
  end loop;
end $$;
alter table private.otp_access_grants enable row level security;
alter table private.otp_browser_devices enable row level security;
alter table private.otp_session_details enable row level security;
alter table private.otp_access_events enable row level security;
create or replace function private.prevent_otp_event_mutation() returns trigger language plpgsql as $$
begin raise exception 'OTP access events are append-only'; end $$;
drop trigger if exists otp_events_append_only on private.otp_access_events;
create trigger otp_events_append_only before update or delete on private.otp_access_events
  for each row execute function private.prevent_otp_event_mutation();

-- Additive. Existing customers and admin-created accounts retain their access.
alter table private.customers add column if not exists email_verified_at timestamptz;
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
alter table private.registration_email_challenges enable row level security;
do $$
declare role_name text;
begin
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('grant select,insert,update,delete on private.registration_email_challenges to %I', role_name);
    end if;
  end loop;
  -- Roles are granted access individually; public/anonymous users have no access.
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('drop policy if exists %I on private.registration_email_challenges', 'registration_email_' || role_name);
      execute format('create policy %I on private.registration_email_challenges for all to %I using (true) with check (true)', 'registration_email_' || role_name, role_name);
    end if;
  end loop;
end $$;

-- The server roles need schema access as well as the table grants above.
do $$
declare runtime_role text;
begin
  foreach runtime_role in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=runtime_role) then
      execute format('grant usage on schema private,otp to %I',runtime_role);
      execute format('grant select on otp.accounts to %I',runtime_role);
    end if;
  end loop;
end $$;

-- Abort instead of reporting success for an incompatible pre-existing table.
do $$
declare missing_columns text;
begin
  with expected(table_name,columns_csv) as (values
    ('customers','phone,approval_status,approved_at,approved_by,rejected_at,email_verified_at'),
    ('customer_sessions','remember_me'),
    ('otp_access_grants','id,customer_id,account_id,status,assigned_at,expires_at,revoked_at'),
    ('otp_browser_devices','id,customer_id,token_hash,label,first_seen_at'),
    ('otp_session_details','session_id,device_id,browser,os,device_type,user_agent,ip_hash'),
    ('otp_access_events','id,customer_id,session_id,account_id,event_type,outcome,reason,occurred_at'),
    ('registration_email_challenges','token_hash,phone,email,code_hash,attempts,created_at,expires_at,sent_at,consumed_at')
  ), required as (
    select table_name,unnest(string_to_array(columns_csv,',')) as column_name from expected
  )
  select string_agg(r.table_name||'.'||r.column_name,', ' order by r.table_name,r.column_name)
    into missing_columns
    from required r left join information_schema.columns c
      on c.table_schema='private' and c.table_name=r.table_name and c.column_name=r.column_name
    where c.column_name is null;
  if missing_columns is not null then
    raise exception 'Incompatible schema; repair rolled back. Missing: %',missing_columns;
  end if;
end $$;
commit;
select 'OTP_SCHEMA_REPAIRED' as result;
