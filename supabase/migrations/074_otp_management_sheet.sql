-- Additive: account rows and customer grants remain in their existing tables.
-- No fixture data or credentials are imported from local preview.
begin;

create table if not exists private.otp_sheet_accounts (
  account_id uuid primary key references otp.accounts(id) on delete cascade,
  account_type text not null default 'ACC SHARE',
  recorded_on date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  purchased_on date,
  password_ciphertext bytea,
  password_iv bytea,
  password_auth_tag bytea,
  password_key_version integer default 1
);

revoke all on private.otp_sheet_accounts from public;
alter table private.otp_sheet_accounts enable row level security;
do $$
declare role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('revoke all on private.otp_sheet_accounts from %I', role_name);
    end if;
  end loop;
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('grant select, insert, update, delete on private.otp_sheet_accounts to %I', role_name);
      execute format('drop policy if exists %I on private.otp_sheet_accounts', 'sheet_' || role_name);
      execute format('create policy %I on private.otp_sheet_accounts for all to %I using (true) with check (true)', 'sheet_' || role_name, role_name);
    end if;
  end loop;
end $$;

commit;
