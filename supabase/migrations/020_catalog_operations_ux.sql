begin;

alter table public.shop_products
  add column if not exists compare_at_price numeric(14, 2);

alter table public.shop_products
  drop constraint if exists shop_products_compare_at_price_check;
alter table public.shop_products
  add constraint shop_products_compare_at_price_check
  check (compare_at_price is null or compare_at_price > sell_price);

alter table private.providers
  add column if not exists last_synced_at timestamptz,
  add column if not exists last_sync_status text not null default 'NEVER',
  add column if not exists last_sync_message text,
  add column if not exists last_sync_stats jsonb not null default '{}'::jsonb;

alter table private.providers
  drop constraint if exists providers_last_sync_status_check;
alter table private.providers
  add constraint providers_last_sync_status_check
  check (last_sync_status in ('NEVER', 'RUNNING', 'SUCCESS', 'FAILED'));

revoke all on public.shop_products from public, anon, authenticated;
grant select, insert, update, delete on public.shop_products to app_runtime;

commit;
