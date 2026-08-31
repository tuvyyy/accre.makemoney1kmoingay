begin;

-- Every checkout gets one server-authoritative deadline, even when a PayOS
-- link has not been created yet. This prevents abandoned carts holding stock.
update private.orders
set payment_expires_at = created_at + interval '3 minutes'
where status = 'CHO_THANH_TOAN'
  and payment_status = 'PENDING'
  and payment_expires_at is null;

create index if not exists orders_unpaid_payment_expiry_idx
  on private.orders(payment_expires_at, id)
  where status = 'CHO_THANH_TOAN'
    and payment_status = 'PENDING'
    and payment_expires_at is not null;

comment on index private.orders_unpaid_payment_expiry_idx is
  'Drives the expiration worker that releases vouchers and local inventory holds.';

commit;
