begin;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Runs as the database owner through pg_cron, independently of Vercel Hobby
-- cron limits. Reuses Vault secrets configured by 069_order_expiration_scheduler.sql
-- and only sends an HTTP request when pending, retryable, or stale jobs exist.
create or replace function private.invoke_fulfillment_jobs_worker()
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
    select 1 from private.fulfillment_jobs
    where (status in ('PENDING', 'FAILED_SAFE') and attempts < max_attempts and next_attempt_at <= now())
       or (status = 'PROCESSING' and locked_at < now() - interval '10 minutes')
  ) then
    return null;
  end if;

  select decrypted_secret into worker_base_url from vault.decrypted_secrets where name = 'accre_worker_base_url';
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name = 'accre_worker_cron_secret';
  if worker_base_url is null or worker_secret is null then
    raise exception 'Fulfillment worker Vault settings are missing';
  end if;

  signed_at := floor(extract(epoch from clock_timestamp()))::bigint::text;
  return net.http_post(
    url := rtrim(worker_base_url, '/') || '/api/cron/process-fulfillment-jobs',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-fulfillment-timestamp', signed_at,
      'x-fulfillment-signature', encode(extensions.hmac('accre:fulfillment-jobs:v1:' || signed_at, worker_secret, 'sha256'), 'hex')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function private.invoke_fulfillment_jobs_worker() from public, anon, authenticated, app_runtime;

-- Poll every 15 seconds for RoboticVN async deliveries, safe retries, and stale locks.
-- Zero HTTP requests are sent when the fulfillment queue is idle.
select cron.schedule('accre-process-fulfillment-jobs', '15 seconds', 'select private.invoke_fulfillment_jobs_worker();');
select cron.alter_job(jobid, active := true) from cron.job where jobname = 'accre-process-fulfillment-jobs';

commit;
