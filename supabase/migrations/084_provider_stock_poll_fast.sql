begin;

-- Poll supplier stock every 5 seconds. The worker skips a tick that starts
-- within 4 seconds of the last one, and RoboticVN keeps its 20-second pace.
-- New or removed packages trigger the full catalog sync from the stock worker.
select cron.unschedule('accre-sync-stock')
where exists (select 1 from cron.job where jobname = 'accre-sync-stock');
select cron.schedule('accre-sync-stock', '5 seconds', 'select private.invoke_provider_stock_worker();');

-- The catalog worker runs up to 60 seconds now that it may start a catalog sync.
create or replace function private.invoke_provider_stock_worker()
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
    where code in ('CANBOSO', 'SUNNYCAPCUT', 'ROBOTICVN', 'NASTELE')
      and is_active and archived_at is null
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
    raise exception 'Provider stock worker Vault settings are missing';
  end if;

  signed_at := floor(extract(epoch from clock_timestamp()))::bigint::text;
  return net.http_post(
    url := rtrim(worker_base_url, '/') || '/api/cron/sync-stock',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-provider-sync-timestamp', signed_at,
      'x-provider-sync-signature', encode(extensions.hmac('accre:provider-stock:v1:' || signed_at, worker_secret, 'sha256'), 'hex')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 59000
  );
end;
$$;

revoke all on function private.invoke_provider_stock_worker() from public, anon, authenticated, app_runtime;

commit;
