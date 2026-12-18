begin;

-- New jobs were inserted without next_attempt_at, and "null <= now()" is never
-- true, so the 15-second scheduler never woke the worker for them. Treat a
-- missing time as due now, give the column a default, and backfill queued jobs.
alter table private.fulfillment_jobs alter column next_attempt_at set default now();

update private.fulfillment_jobs
set next_attempt_at = now()
where next_attempt_at is null and status in ('PENDING', 'FAILED_SAFE');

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
    where (status = 'PENDING' and attempts < max_attempts
           and (next_attempt_at is null or next_attempt_at <= now()))
       or (status = 'FAILED_SAFE' and attempts < max_attempts and next_attempt_at <= now())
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

commit;
