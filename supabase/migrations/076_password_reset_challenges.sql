-- Additive. Adds one-time email OTP challenges for customer password reset.
begin;

create table if not exists private.password_reset_challenges (
  token_hash text primary key,
  customer_id uuid not null references private.customers(id) on delete cascade,
  email text not null,
  code_hash text not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  sent_at timestamptz,
  consumed_at timestamptz
);

create index if not exists password_reset_challenges_expiry_idx
  on private.password_reset_challenges(expires_at);

create index if not exists password_reset_challenges_customer_idx
  on private.password_reset_challenges(customer_id, created_at desc);

alter table private.password_reset_challenges enable row level security;

do $$
declare role_name text;
begin
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('grant select,insert,update,delete on private.password_reset_challenges to %I', role_name);
    end if;
  end loop;
  -- Roles are granted access individually; public/anonymous users have no access.
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('drop policy if exists %I on private.password_reset_challenges', 'password_reset_' || role_name);
      execute format('create policy %I on private.password_reset_challenges for all to %I using (true) with check (true)', 'password_reset_' || role_name, role_name);
    end if;
  end loop;
end $$;

commit;
