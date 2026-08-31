begin;

alter table private.fulfillment_jobs
  add column if not exists reconciliation_status text not null default 'NOT_REQUIRED',
  add column if not exists reconciliation_required_at timestamptz,
  add column if not exists reconciled_at timestamptz,
  add column if not exists reconciled_by uuid references private.admin_users(id) on delete set null,
  add column if not exists reconciliation_note text;

update private.fulfillment_jobs
set reconciliation_status = 'PENDING',
    reconciliation_required_at = coalesce(reconciliation_required_at, updated_at, now())
where status = 'UNKNOWN'
  and reconciliation_status = 'NOT_REQUIRED';

alter table private.fulfillment_jobs
  drop constraint if exists fulfillment_jobs_reconciliation_status_check;

alter table private.fulfillment_jobs
  add constraint fulfillment_jobs_reconciliation_status_check
  check (reconciliation_status in (
    'NOT_REQUIRED',
    'PENDING',
    'CONFIRMED_NOT_CREATED',
    'CONFIRMED_DELIVERED'
  ));

create index if not exists fulfillment_jobs_pending_reconciliation_idx
  on private.fulfillment_jobs(reconciliation_required_at, id)
  where status = 'UNKNOWN' and reconciliation_status = 'PENDING';

comment on column private.fulfillment_jobs.reconciliation_status is
  'Explicit admin resolution for provider calls whose result cannot be proven automatically.';

comment on column private.fulfillment_jobs.reconciliation_note is
  'Required admin evidence summary; never store delivery secrets in this field.';

commit;
