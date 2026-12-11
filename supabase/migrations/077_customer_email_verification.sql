-- Additive. Lets a signed-in customer without an email add and verify one
-- (needed for self-service password reset). Existing accounts are unchanged.
begin;

create table if not exists private.customer_email_challenges (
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

create index if not exists customer_email_challenges_expiry_idx
  on private.customer_email_challenges(expires_at);

create index if not exists customer_email_challenges_customer_idx
  on private.customer_email_challenges(customer_id, created_at desc);

alter table private.customer_email_challenges enable row level security;

do $$
declare role_name text;
begin
  foreach role_name in array array['app_runtime','botacc_runtime_login'] loop
    if exists(select 1 from pg_roles where rolname=role_name) then
      execute format('grant select,insert,update,delete on private.customer_email_challenges to %I', role_name);
      execute format('drop policy if exists %I on private.customer_email_challenges', 'customer_email_' || role_name);
      execute format('create policy %I on private.customer_email_challenges for all to %I using (true) with check (true)', 'customer_email_' || role_name, role_name);
    end if;
  end loop;
end $$;

commit;
