begin;

alter table public.shop_products
  add column if not exists show_on_web boolean not null default true,
  add column if not exists show_on_telegram boolean not null default false;

comment on column public.shop_products.show_on_web is
  'Local merchandising flag. Provider synchronization must not overwrite it.';
comment on column public.shop_products.show_on_telegram is
  'Local merchandising flag. Provider synchronization must not overwrite it.';

create index if not exists shop_products_web_catalog_idx
  on public.shop_products (updated_at desc, id)
  where is_active and show_on_web;

create index if not exists shop_products_telegram_catalog_idx
  on public.shop_products (name, id)
  where is_active and show_on_telegram;

alter table private.orders
  add column if not exists payos_bank_code text,
  add column if not exists payos_account_number text,
  add column if not exists payos_account_name text,
  add column if not exists payos_description text;

comment on column private.orders.payos_bank_code is 'Safe PayOS destination bank BIN/code for payment instructions.';
comment on column private.orders.payos_account_number is 'Safe PayOS destination account number for payment instructions.';
comment on column private.orders.payos_account_name is 'Safe PayOS destination account name for payment instructions.';
comment on column private.orders.payos_description is 'PayOS transfer description returned for this payment link.';

commit;
