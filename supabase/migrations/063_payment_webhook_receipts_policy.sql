-- Fix RLS policy for payment_webhook_receipts to allow app_runtime to insert/update receipts.
begin;

grant select, insert, update on table private.payment_webhook_receipts to app_runtime;

drop policy if exists app_runtime_all on private.payment_webhook_receipts;
create policy app_runtime_all on private.payment_webhook_receipts
  for all to app_runtime using (true) with check (true);

commit;

