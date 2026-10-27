-- Additive. Existing customers and admin-created accounts retain their access.
begin;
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
commit;
