begin;

alter table private.orders
  add column if not exists payment_review_reason text;

update private.orders
set payment_review_reason = 'LATE_AFTER_CANCELLATION'
where payment_review_required = true and payment_review_reason is null;

alter table private.orders
  drop constraint if exists orders_payment_review_reason_check;

alter table private.orders
  add constraint orders_payment_review_reason_check
  check (
    (payment_review_required = false and payment_review_reason is null)
    or
    (payment_review_required = true and payment_review_reason in (
      'LATE_AFTER_CANCELLATION',
      'AMOUNT_MISMATCH',
      'MULTIPLE_PAYMENT'
    ))
  );

alter table private.payment_events
  add column if not exists review_status text not null default 'NOT_REQUIRED',
  add column if not exists review_reason text,
  add column if not exists review_resolution text,
  add column if not exists review_note text,
  add column if not exists refund_reference text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references private.admin_users(id) on delete set null;

alter table private.payment_events
  drop constraint if exists payment_events_review_status_check;
alter table private.payment_events
  add constraint payment_events_review_status_check
  check (review_status in ('NOT_REQUIRED', 'PENDING', 'RESOLVED'));

alter table private.payment_events
  drop constraint if exists payment_events_review_reason_check;
alter table private.payment_events
  add constraint payment_events_review_reason_check
  check (review_reason is null or review_reason in (
    'UNMATCHED_ORDER',
    'AMOUNT_MISMATCH',
    'LATE_AFTER_CANCELLATION',
    'MULTIPLE_PAYMENT'
  ));

alter table private.payment_events
  drop constraint if exists payment_events_review_resolution_check;
alter table private.payment_events
  add constraint payment_events_review_resolution_check
  check (review_resolution is null or review_resolution = 'REFUNDED');

alter table private.payment_events
  drop constraint if exists payment_events_review_state_check;
alter table private.payment_events
  add constraint payment_events_review_state_check
  check (
    (review_status = 'NOT_REQUIRED'
      and review_reason is null
      and review_resolution is null
      and reviewed_at is null)
    or
    (review_status = 'PENDING'
      and review_reason is not null
      and review_resolution is null
      and reviewed_at is null)
    or
    (review_status = 'RESOLVED'
      and review_reason is not null
      and review_resolution = 'REFUNDED'
      and refund_reference is not null
      and reviewed_at is not null)
  );

update private.payment_events payment_event
set review_status = 'PENDING',
    review_reason = coalesce(target_order.payment_review_reason, 'LATE_AFTER_CANCELLATION')
from private.orders target_order
where payment_event.matched_order_id = target_order.id
  and target_order.payment_review_required = true
  and payment_event.status = 'MATCHED'
  and payment_event.review_status = 'NOT_REQUIRED';

create index if not exists payment_events_pending_review_idx
  on private.payment_events(created_at, id)
  where review_status = 'PENDING';

create table if not exists private.payment_webhook_receipts (
  id uuid primary key default gen_random_uuid(),
  provider_code text not null,
  transaction_id text not null,
  provider_order_code bigint,
  payload_hash text not null,
  raw_payload jsonb,
  outcome text not null default 'RECEIVED',
  payment_event_id uuid references private.payment_events(id) on delete set null,
  matched_order_id uuid references private.orders(id) on delete set null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists payment_webhook_receipts_transaction_idx
  on private.payment_webhook_receipts(provider_code, transaction_id, received_at desc);
create index if not exists payment_webhook_receipts_provider_order_idx
  on private.payment_webhook_receipts(provider_code, provider_order_code, received_at desc)
  where provider_order_code is not null;

revoke all on table private.payment_webhook_receipts from public, anon, authenticated;
grant select, insert, update on table private.payment_webhook_receipts to app_runtime;

drop policy if exists app_runtime_all on private.payment_webhook_receipts;
create policy app_runtime_all on private.payment_webhook_receipts
  for all to app_runtime using (true) with check (true);

comment on column private.orders.payment_review_required is
  'True when verified money is abnormal and fulfillment must remain blocked until refund review is resolved.';
comment on table private.payment_webhook_receipts is
  'One durable receipt per verified webhook delivery, including duplicates and processing failures.';
comment on column private.payment_events.refund_reference is
  'External refund proof entered by an admin; marking resolved never sends money automatically.';

commit;
