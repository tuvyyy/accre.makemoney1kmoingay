create table if not exists provider_products (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references providers(id) on delete set null,
  external_product_id text,
  name text not null,
  cost_price numeric(12,2) not null default 0,
  raw_data jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider_id, external_product_id)
);

create index if not exists provider_products_provider_id_idx on provider_products(provider_id);
create index if not exists provider_products_external_product_id_idx on provider_products(external_product_id);
create index if not exists provider_products_is_active_idx on provider_products(is_active);

create table if not exists shop_products (
  id uuid primary key default gen_random_uuid(),
  provider_product_id uuid references provider_products(id) on delete set null,
  name text not null,
  slug text not null unique,
  sell_price numeric(12,2) not null default 0,
  description text,
  warranty_policy text,
  support_level text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shop_products_provider_product_id_idx on shop_products(provider_product_id);
create index if not exists shop_products_slug_idx on shop_products(slug);
create index if not exists shop_products_is_active_idx on shop_products(is_active);

alter table orders alter column product_id drop not null;
alter table orders alter column product_id drop default;
alter table orders add column if not exists shop_product_id uuid references shop_products(id) on delete set null;
alter table orders add column if not exists provider_product_id uuid references provider_products(id) on delete set null;
alter table orders add column if not exists external_product_id text;
alter table orders add column if not exists warranty_policy_snapshot text;

create index if not exists orders_shop_product_id_idx on orders(shop_product_id);
create index if not exists orders_provider_product_id_idx on orders(provider_product_id);

insert into provider_products (
  provider_id,
  external_product_id,
  name,
  cost_price,
  raw_data,
  is_active,
  created_at,
  updated_at
)
select
  p.provider_id,
  p.external_product_id,
  p.name,
  p.cost_price,
  jsonb_build_object(
    'legacy_product_id', p.id,
    'category', p.category,
    'image_url', p.image_url,
    'stock_status', p.stock_status,
    'fulfillment_type', p.fulfillment_type
  ),
  p.is_active,
  p.created_at,
  p.updated_at
from products p
where p.external_product_id is not null
on conflict (provider_id, external_product_id) do update set
  name = excluded.name,
  cost_price = excluded.cost_price,
  raw_data = provider_products.raw_data || excluded.raw_data,
  is_active = excluded.is_active;

insert into shop_products (
  provider_product_id,
  name,
  slug,
  sell_price,
  description,
  warranty_policy,
  support_level,
  is_active,
  created_at,
  updated_at
)
select
  pp.id,
  p.name,
  p.slug,
  p.sell_price,
  p.description,
  'Bảo hành theo chính sách hiện hành của shop.',
  'STANDARD',
  p.is_active,
  p.created_at,
  p.updated_at
from products p
join provider_products pp
  on pp.provider_id is not distinct from p.provider_id
 and pp.external_product_id = p.external_product_id
where p.external_product_id is not null
on conflict (slug) do update set
  provider_product_id = excluded.provider_product_id,
  name = excluded.name,
  sell_price = excluded.sell_price,
  description = excluded.description,
  warranty_policy = excluded.warranty_policy,
  support_level = excluded.support_level,
  is_active = excluded.is_active;

update orders o
set
  shop_product_id = sp.id,
  provider_product_id = pp.id,
  external_product_id = pp.external_product_id,
  warranty_policy_snapshot = coalesce(o.warranty_policy_snapshot, sp.warranty_policy)
from shop_products sp
join provider_products pp on pp.id = sp.provider_product_id
where o.product_id is not null
  and o.product_name = sp.name
  and o.shop_product_id is null;

drop trigger if exists update_provider_products_updated_at on provider_products;
create trigger update_provider_products_updated_at
before update on provider_products
for each row execute function update_updated_at_column();

drop trigger if exists update_shop_products_updated_at on shop_products;
create trigger update_shop_products_updated_at
before update on shop_products
for each row execute function update_updated_at_column();

alter table provider_products enable row level security;
alter table shop_products enable row level security;

drop policy if exists "Public can read active shop products" on shop_products;
create policy "Public can read active shop products"
on shop_products
for select
to anon, authenticated
using (is_active = true);

drop policy if exists "No public provider products access" on provider_products;
