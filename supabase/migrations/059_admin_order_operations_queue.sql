begin;

-- The operations queue reads the newest fulfillment attempt for each order.
-- A composite covering index keeps that lookup bounded as job history grows.
create index if not exists fulfillment_jobs_admin_order_latest_idx
  on private.fulfillment_jobs (order_id, created_at desc, id desc)
  include (status, last_error_safe, updated_at, reconciliation_status);

comment on index private.fulfillment_jobs_admin_order_latest_idx is
  'Supports the admin exception queue and its latest fulfillment diagnosis.';

commit;
