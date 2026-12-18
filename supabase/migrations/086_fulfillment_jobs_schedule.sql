begin;

-- The 15-second delivery worker schedule from 078 is missing in production, so
-- queued and RoboticVN/Nastele "waiting for account" jobs were never picked up.
-- Recreate it. private.invoke_fulfillment_jobs_worker() comes from 085.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.unschedule('accre-process-fulfillment-jobs')
where exists (select 1 from cron.job where jobname = 'accre-process-fulfillment-jobs');
select cron.schedule('accre-process-fulfillment-jobs', '15 seconds', 'select private.invoke_fulfillment_jobs_worker();');

commit;
