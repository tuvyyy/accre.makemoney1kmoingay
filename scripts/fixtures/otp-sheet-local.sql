-- Local disposable preview only; deliberately not a production migration.
alter table otp.accounts add column if not exists external_id text;
alter table otp.accounts add column if not exists created_at timestamptz not null default now();
alter table otp.accounts add column if not exists updated_at timestamptz not null default now();

create table if not exists private.otp_sheet_accounts (
  account_id uuid primary key references otp.accounts(id) on delete cascade,
  account_type text not null default 'ACC SHARE',
  recorded_on date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  purchased_on date,
  password_ciphertext bytea, password_iv bytea, password_auth_tag bytea,
  password_key_version integer default 1
);
grant select,insert,update,delete on private.otp_sheet_accounts to app_runtime;
