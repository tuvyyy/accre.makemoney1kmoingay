begin;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Runs as the database owner through pg_cron, independently of a local PC.
-- The app role cannot read Vault or invoke this function. Never put the
-- authorization token in cron.job.command (visible in scheduler history).
create or replace function private.invoke_order_expiration_worker()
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
    select 1 from private.orders
    where status = 'CHO_THANH_TOAN'
      and (payment_status = 'PENDING' or (payment_status is null and payos_order_code is null))
      and payment_expires_at <= now()
  ) and not exists (
    select 1 from private.notification_deliveries delivery
    join private.notification_events event on event.id = delivery.event_id
    where event.event_type = 'ORDER_EXPIRED' and delivery.attempts < 5
      and ((delivery.status in ('PENDING', 'RETRY') and delivery.next_attempt_at <= now())
        or (delivery.status = 'PROCESSING' and delivery.locked_at < now() - interval '10 minutes'))
  ) then
    return null;
  end if;

  select decrypted_secret into worker_base_url from vault.decrypted_secrets where name = 'accre_worker_base_url';
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name = 'accre_worker_cron_secret';
  if worker_base_url is null or worker_secret is null then
    raise exception 'Order expiration worker Vault settings are missing';
  end if;
  signed_at := floor(extract(epoch from clock_timestamp()))::bigint::text;
  return net.http_post(
    url := rtrim(worker_base_url, '/') || '/api/cron/expire-order-holds',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-expiration-timestamp', signed_at,
      'x-expiration-signature', encode(extensions.hmac('accre:order-expiration:v1:' || signed_at, worker_secret, 'sha256'), 'hex')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function private.invoke_order_expiration_worker() from public, anon, authenticated, app_runtime;

-- Configure the two Vault settings before applying this migration. No HTTP
-- requests are made while there is no expired checkout or notification retry.
select cron.schedule('accre-expire-order-holds', '15 seconds', 'select private.invoke_order_expiration_worker();');
select cron.alter_job(jobid, active := true) from cron.job where jobname = 'accre-expire-order-holds';

commit;
