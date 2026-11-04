-- Disposable local test database only. Never apply this fixture to Supabase.
create schema private;
create schema otp;
create role app_runtime nologin;
-- Empty order tables needed by the existing admin shell summaries.
create table private.orders (
  id uuid primary key default gen_random_uuid(),status text not null default 'DA_GIAO_HANG',
  payment_review_required boolean not null default false,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table private.fulfillment_jobs (
  id uuid primary key default gen_random_uuid(),order_id uuid references private.orders(id),status text,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table private.admin_users (
  id uuid primary key default gen_random_uuid(),email text,role text not null,
  is_active boolean not null default true,session_version integer not null default 1
);
create table private.admin_sessions (
  id uuid primary key default gen_random_uuid(),admin_user_id uuid references private.admin_users(id),
  token_hash text unique not null,csrf_token_hash text not null,
  mfa_verified_at timestamptz,last_reauthenticated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,absolute_expires_at timestamptz not null,
  session_version integer not null,revoked_at timestamptz
);
create table private.customers (
  id uuid primary key default gen_random_uuid(), name text, contact text unique,
  email text, password_hash text, password_changed_at timestamptz,
  is_active boolean not null default true, approval_status text not null default 'PENDING',
  approved_at timestamptz, approved_by uuid, rejected_at timestamptz,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index customers_email_unique_idx on private.customers(lower(email)) where email is not null;
create table private.customer_sessions (
  id uuid primary key default gen_random_uuid(),customer_id uuid not null references private.customers(id),
  token_hash text unique not null,csrf_token_hash text not null,
  created_at timestamptz not null default now(),last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,absolute_expires_at timestamptz not null,
  ip_hash text,user_agent_hash text,revoked_at timestamptz
);
create table private.rate_limits (
  scope text not null,subject_hash text not null,window_started_at timestamptz not null,
  attempts integer not null,blocked_until timestamptz,primary key(scope,subject_hash)
);
create table private.audit_logs (
  id bigint generated always as identity primary key,event_type text,actor_type text,
  actor_id uuid,order_id uuid,outcome text,ip_hash text,metadata jsonb,created_at timestamptz default now()
);
create table otp.accounts (
  id uuid primary key default gen_random_uuid(),email text not null,normalized_email text unique not null,label text,
  status text not null default 'ACTIVE',max_users integer not null default 6,
  totp_secret_ciphertext bytea,totp_secret_iv bytea,totp_secret_auth_tag bytea,totp_key_version integer default 1,
  totp_algorithm text default 'SHA1',totp_digits integer default 6,totp_period integer default 30
);
create table otp.audit_logs (
  id uuid primary key default gen_random_uuid(), event_type text not null,
  outcome text not null, metadata jsonb not null default '{}',
  ip_hash text, user_agent_hash text, created_at timestamptz not null default now()
);
grant usage on schema private,otp to app_runtime;
grant select,insert,update,delete on all tables in schema private,otp to app_runtime;
grant usage,select on all sequences in schema private to app_runtime;
