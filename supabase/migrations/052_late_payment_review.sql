begin;

alter table private.orders
  add column if not exists payment_review_required boolean not null default false;

create index if not exists orders_payment_review_required_idx
  on private.orders(updated_at desc)
  where payment_review_required = true;

comment on column private.orders.payment_review_required is
  'True when verified money arrived after the order was cancelled and an admin must record the refund.';

commit;
