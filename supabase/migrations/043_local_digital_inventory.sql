-- PostgreSQL enum values must be committed before they can be used by later
-- statements. Keep this statement outside the inventory schema transaction.
alter type fulfillment_type add value if not exists 'LOCAL_INVENTORY';

begin;

alter table public.shop_products
  add column if not exists fulfillment_mode text;

alter table public.shop_products
  drop constraint if exists shop_products_fulfillment_mode_check;
alter table public.shop_products
  add constraint shop_products_fulfillment_mode_check
  check (fulfillment_mode is null or fulfillment_mode in ('API', 'LOCAL_INVENTORY', 'MANUAL'));

comment on column public.shop_products.fulfillment_mode is
  'Local fulfillment override. NULL preserves the provider product behavior.';

create table if not exists private.product_inventory_items (
  id uuid primary key default gen_random_uuid(),
  shop_product_id uuid not null references public.shop_products(id) on delete restrict,
  status text not null default 'AVAILABLE',
  delivery_ciphertext bytea not null,
  delivery_iv bytea not null,
  delivery_auth_tag bytea not null,
  delivery_key_version smallint not null,
  display_hint text,
  reserved_order_id uuid references private.orders(id) on delete restrict,
  reserved_at timestamptz,
  delivered_order_id uuid references private.orders(id) on delete restrict,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_inventory_items_status_check
    check (status in ('AVAILABLE', 'RESERVED', 'DELIVERED', 'DISABLED')),
  constraint product_inventory_items_state_check check (
    (status = 'AVAILABLE' and reserved_order_id is null and reserved_at is null
      and delivered_order_id is null and delivered_at is null)
    or
    (status = 'DISABLED' and reserved_order_id is null and reserved_at is null
      and delivered_order_id is null and delivered_at is null)
    or
    (status = 'RESERVED' and reserved_order_id is not null and reserved_at is not null
      and delivered_order_id is null and delivered_at is null)
    or
    (status = 'DELIVERED' and reserved_order_id is not null and reserved_at is not null
      and delivered_order_id = reserved_order_id and delivered_at is not null)
  )
);

create index if not exists product_inventory_items_product_status_idx
  on private.product_inventory_items(shop_product_id, status, created_at, id);
create index if not exists product_inventory_items_reserved_order_idx
  on private.product_inventory_items(reserved_order_id)
  where reserved_order_id is not null;
create index if not exists product_inventory_items_delivered_order_idx
  on private.product_inventory_items(delivered_order_id)
  where delivered_order_id is not null;
create unique index if not exists product_inventory_items_one_item_per_order_idx
  on private.product_inventory_items(reserved_order_id)
  where reserved_order_id is not null;
create unique index if not exists product_inventory_items_delivered_once_idx
  on private.product_inventory_items(delivered_order_id)
  where delivered_order_id is not null;

create or replace function private.touch_product_inventory_item()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists product_inventory_items_touch_updated_at
  on private.product_inventory_items;
create trigger product_inventory_items_touch_updated_at
before update on private.product_inventory_items
for each row execute function private.touch_product_inventory_item();

revoke all on private.product_inventory_items from public, anon, authenticated;
grant select, insert, update on private.product_inventory_items to app_runtime;
alter table private.product_inventory_items enable row level security;
drop policy if exists app_runtime_all on private.product_inventory_items;
create policy app_runtime_all on private.product_inventory_items
  for all to app_runtime using (true) with check (true);

commit;
