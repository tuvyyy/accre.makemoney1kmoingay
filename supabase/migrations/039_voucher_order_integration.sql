begin;

alter table private.orders
  add column list_price_snapshot numeric(14,0),
  add column discount_amount numeric(14,0) not null default 0,
  add column voucher_id uuid references private.vouchers(id) on delete restrict,
  add column voucher_code_snapshot text;

update private.orders
set list_price_snapshot = round(sell_price)
where list_price_snapshot is null;

alter table private.orders
  alter column list_price_snapshot set not null,
  add constraint orders_list_price_snapshot_check check (list_price_snapshot >= 0),
  add constraint orders_discount_amount_check check (
    discount_amount >= 0 and discount_amount <= list_price_snapshot
  ),
  add constraint orders_voucher_code_snapshot_check check (
    voucher_code_snapshot is null
    or voucher_code_snapshot ~ '^[A-Z0-9_-]{3,32}$'
  ),
  add constraint orders_voucher_snapshot_consistency_check check (
    (voucher_id is null and voucher_code_snapshot is null and discount_amount = 0)
    or (voucher_id is not null and voucher_code_snapshot is not null)
  );

create index orders_voucher_id_idx on private.orders(voucher_id)
where voucher_id is not null;

comment on column private.orders.list_price_snapshot is
  'Authoritative shop list price when the order was created.';
comment on column private.orders.discount_amount is
  'Voucher discount reserved when the order was created.';
comment on column private.orders.voucher_code_snapshot is
  'Normalized customer-facing voucher code snapshot; never used for recalculation.';

commit;
