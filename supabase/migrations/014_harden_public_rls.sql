create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text,
  contact text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists customers_contact_unique_idx
on customers(contact)
where contact is not null;

alter table orders
add column if not exists customer_id uuid references customers(id) on delete set null;

create index if not exists orders_customer_id_idx on orders(customer_id);

create unique index if not exists fulfillment_jobs_one_active_per_order
on fulfillment_jobs(order_id)
where status in ('PENDING', 'PROCESSING', 'SUCCESS');

alter table if exists orders enable row level security;
alter table if exists payment_events enable row level security;
alter table if exists order_events enable row level security;
alter table if exists api_logs enable row level security;
alter table if exists fulfillment_jobs enable row level security;
alter table if exists customers enable row level security;
alter table if exists providers enable row level security;
alter table if exists products enable row level security;
alter table if exists provider_products enable row level security;
alter table if exists shop_products enable row level security;
alter table if exists settings enable row level security;

do $$
declare
  policy_record record;
begin
  for policy_record in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any(array[
        'orders',
        'payment_events',
        'order_events',
        'api_logs',
        'fulfillment_jobs',
        'customers',
        'providers',
        'products',
        'provider_products',
        'settings',
        'shop_products'
      ])
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );
  end loop;
end $$;

revoke all on table orders from anon, authenticated;
revoke all on table payment_events from anon, authenticated;
revoke all on table order_events from anon, authenticated;
revoke all on table api_logs from anon, authenticated;
revoke all on table fulfillment_jobs from anon, authenticated;
revoke all on table customers from anon, authenticated;
revoke all on table providers from anon, authenticated;
revoke all on table products from anon, authenticated;
revoke all on table provider_products from anon, authenticated;
revoke all on table shop_products from anon, authenticated;
revoke all on table settings from anon, authenticated;

drop view if exists public_shop_products;

create view public_shop_products
with (security_barrier = true)
as
select
  sp.id,
  sp.name,
  sp.slug,
  sp.description,
  sp.sell_price,
  coalesce(
    pp.raw_data ->> 'image_url',
    pp.raw_data ->> 'thumbnail_url'
  ) as image_url,
  coalesce(
    pp.raw_data ->> 'category_name',
    case
      when jsonb_typeof(pp.raw_data -> 'category') = 'object'
        then pp.raw_data -> 'category' ->> 'name'
      else pp.raw_data ->> 'category'
    end
  ) as category,
  case
    when lower(coalesce(pp.raw_data ->> 'api_enabled', '')) = 'false'
      then 'DISABLED'
    when pp.raw_data ? 'stock'
      and (pp.raw_data ->> 'stock') ~ '^-?[0-9]+(\.[0-9]+)?$'
      and (pp.raw_data ->> 'stock')::numeric > 0
      then 'AVAILABLE'
    when pp.raw_data ? 'stock'
      then 'OUT_OF_STOCK'
    else 'AVAILABLE'
  end as stock_status,
  sp.support_level,
  sp.warranty_policy,
  sp.is_active
from shop_products sp
left join provider_products pp on pp.id = sp.provider_product_id
where sp.is_active = true;

revoke all on public_shop_products from public;
grant select on public_shop_products to anon, authenticated;
