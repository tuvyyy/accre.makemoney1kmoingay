begin;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create extension if not exists pgcrypto with schema extensions;

-- Prefer the catalog-only key. Keep the worker in 079 compatible with
-- installations that already use the shared Vault settings from 069.
create or replace function private.invoke_provider_sync_worker()
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  worker_base_url text;
  worker_secret text;
  signed_at text;
begin
  if not exists (
    select 1 from private.providers
    where code in ('CANBOSO', 'SUNNYCAPCUT', 'ROBOTICVN')
      and is_active = true
      and archived_at is null
      and (
        last_synced_at is null
        or (last_sync_status <> 'RUNNING' and last_synced_at <= now() - interval '15 minutes')
        or (last_sync_status = 'RUNNING' and last_synced_at <= now() - case when code = 'ROBOTICVN' then interval '3 minutes' else interval '2 minutes' end)
      )
  ) then
    return null;
  end if;

  select decrypted_secret into worker_secret from vault.decrypted_secrets where name = 'accre_provider_sync_secret';
  if worker_secret is not null then
    select decrypted_secret into worker_base_url from vault.decrypted_secrets where name = 'accre_provider_sync_url';
    if length(worker_secret) < 32 then raise exception 'Invalid provider sync key'; end if;
  else
    select decrypted_secret into worker_base_url from vault.decrypted_secrets where name = 'accre_worker_base_url';
    select decrypted_secret into worker_secret from vault.decrypted_secrets where name = 'accre_worker_cron_secret';
  end if;
  if worker_base_url is null or worker_base_url !~ '^https://[a-zA-Z0-9.-]+/?$' or nullif(worker_secret, '') is null then
    raise exception 'Provider sync worker Vault settings are missing';
  end if;

  signed_at := floor(extract(epoch from clock_timestamp()))::bigint::text;
  return net.http_post(
    url := rtrim(worker_base_url, '/') || '/api/cron/sync-providers',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-provider-sync-timestamp', signed_at,
      'x-provider-sync-signature', encode(extensions.hmac('accre:provider-sync:v1:' || signed_at, worker_secret, 'sha256'), 'hex')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function private.invoke_provider_sync_worker() from public, anon, authenticated, app_runtime;

-- Check locally once per minute. Only due providers trigger a single signed HTTP call.
select cron.schedule('accre-sync-providers', '* * * * *', 'select private.invoke_provider_sync_worker();');
select cron.alter_job(jobid, active := true) from cron.job where jobname = 'accre-sync-providers';

commit;
