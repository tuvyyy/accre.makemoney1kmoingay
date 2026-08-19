begin;

alter table private.orders
  add column if not exists payment_expires_at timestamptz;

-- Existing pending links become eligible for cleanup using the same three-minute
-- window. Paid and finalized orders are deliberately left untouched.
update private.orders
set payment_expires_at = coalesce(updated_at, created_at) + interval '3 minutes'
where status = 'CHO_THANH_TOAN'
  and payment_status = 'PENDING'
  and payos_order_code is not null
  and payment_expires_at is null;

create index if not exists orders_pending_payment_expiry_idx
  on private.orders(payment_expires_at)
  where status = 'CHO_THANH_TOAN'
    and payment_status = 'PENDING'
    and payos_order_code is not null;

comment on column private.orders.payment_expires_at is
  'Server-authoritative deadline for a pending PayOS payment link.';

commit;
