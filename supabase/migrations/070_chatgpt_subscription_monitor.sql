begin;

-- Passwords and browser sessions stay encrypted; only server/worker roles can read them.
create table otp.chatgpt_monitors (
  account_id uuid primary key references otp.accounts(id) on delete cascade,
  credential_ciphertext bytea not null,
  credential_iv bytea not null check (octet_length(credential_iv) = 12),
  credential_auth_tag bytea not null,
  credential_key_version integer not null,
  revision uuid not null default gen_random_uuid(),
  session_ciphertext bytea,
  session_iv bytea,
  session_auth_tag bytea,
  session_key_version integer,
  enabled boolean not null default true,
  status text not null default 'UNKNOWN' check (status in ('UNKNOWN','PLUS','PRO','FREE','AUTH_REQUIRED','ERROR')),
  last_known_plan text check (last_known_plan in ('PLUS','PRO','FREE')),
  period_end timestamptz,
  period_kind text check (period_kind in ('RENEWAL','EXPIRY')),
  last_checked_at timestamptz,
  attempted_at timestamptz,
  next_check_at timestamptz not null default now(),
  lost_plus_at timestamptz,
  error_code text check (error_code in ('VERIFICATION_REQUIRED','LOGIN_FAILED','UNRECOGNIZED_PLAN','ACCOUNT_MISMATCH','TIMEOUT','CHECK_FAILED','KEY_UNAVAILABLE','BROWSER_UNAVAILABLE')),
  lease_token uuid,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
create index chatgpt_monitors_due_idx on otp.chatgpt_monitors(next_check_at) where enabled;

create table otp.chatgpt_monitor_workers (
  id text primary key check (length(id) between 1 and 100),
  last_seen_at timestamptz not null default now(),
  status text not null check (status in ('READY','BUSY','BROWSER_UNAVAILABLE','STOPPED'))
);

revoke all on otp.chatgpt_monitors, otp.chatgpt_monitor_workers from public, anon, authenticated;
alter table otp.chatgpt_monitors enable row level security;
alter table otp.chatgpt_monitor_workers enable row level security;
create policy chatgpt_monitor_runtime on otp.chatgpt_monitors for all to app_runtime using (true) with check (true);
create policy chatgpt_worker_runtime on otp.chatgpt_monitor_workers for all to app_runtime using (true) with check (true);
grant select,insert,update,delete on otp.chatgpt_monitors, otp.chatgpt_monitor_workers to app_runtime;

commit;
