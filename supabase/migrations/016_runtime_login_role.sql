begin;

-- The login starts disabled. setup-secure-runtime generates a password verifier
-- locally and enables LOGIN through the Supabase SQL Editor or an owner session.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'botacc_runtime_login') then
    create role botacc_runtime_login
      nologin inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls
      connection limit 20;
  end if;
end $$;

grant app_runtime to botacc_runtime_login;

commit;
