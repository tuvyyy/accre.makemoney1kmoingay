begin;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Runs as the database owner through pg_cron every 10 minutes.
-- Reuses Vault secrets from 069_order_expiration_scheduler.sql and only sends
-- an HTTP request when at least one active API provider is due for sync (>= 15m).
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
        or (last_sync_status = 'RUNNING' and last_synced_at <= now() - interval '5 minutes')
      )
  ) then
    return null;
  end if;

  select decrypted_secret into worker_base_url from vault.decrypted_secrets where name = 'accre_worker_base_url';
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name = 'accre_worker_cron_secret';
  if worker_base_url is null or worker_secret is null then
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

-- Sync one due API provider every 10 minutes (round-robin by oldest last_synced_at).
select cron.schedule('accre-sync-providers', '*/10 * * * *', 'select private.invoke_provider_sync_worker();');
select cron.alter_job(jobid, active := true) from cron.job where jobname = 'accre-sync-providers';

commit;
