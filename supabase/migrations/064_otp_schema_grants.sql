-- 064_otp_schema_grants.sql
-- Grant schema and table access for 2FA OTP system to runtime application roles

begin;

grant usage on schema otp to app_runtime, botacc_runtime_login;
grant select, insert, update, delete on all tables in schema otp to app_runtime, botacc_runtime_login;
grant usage, select on all sequences in schema otp to app_runtime, botacc_runtime_login;

alter default privileges in schema otp grant select, insert, update, delete on tables to app_runtime, botacc_runtime_login;
alter default privileges in schema otp grant usage, select on sequences to app_runtime, botacc_runtime_login;

commit;
