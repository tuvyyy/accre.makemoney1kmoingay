-- Disposable local UI preview only. Never apply this fixture to Supabase.
do $$ begin
  if current_database() <> 'accre_otp_preview' then
    raise exception 'Storefront fixtures require the disposable local database';
  end if;
end $$;

create table if not exists private.settings (
  key text primary key, value jsonb not null, updated_at timestamptz not null default now()
);
create table if not exists private.providers (
  id uuid primary key default gen_random_uuid(), code text unique not null, name text not null,
  type text not null default 'MANUAL', is_active boolean not null default true,
  base_url text, api_key_env_name text, description text, archived_at timestamptz,
  health_status text, balance_status text, circuit_open_until timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists private.provider_products (
  id uuid primary key default gen_random_uuid(), provider_id uuid references private.providers(id),
  external_product_id text not null, name text not null, cost_price numeric not null default 0,
  is_active boolean not null default true, archived_at timestamptz, raw_data jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(provider_id,external_product_id)
);
create table if not exists public.shop_products (
  id uuid primary key default gen_random_uuid(), provider_product_id uuid references private.provider_products(id),
  slug text unique not null, name text not null, description text, sell_price numeric not null,
  compare_at_price numeric, support_level text, warranty_policy text,
  fulfillment_mode text not null default 'LOCAL_INVENTORY', checkout_input_mode text not null default 'NONE',
  is_active boolean not null default true, show_on_web boolean not null default true,
  show_on_telegram boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists private.product_inventory_items (
  id uuid primary key default gen_random_uuid(), shop_product_id uuid references public.shop_products(id),
  status text not null default 'AVAILABLE'
);

insert into private.providers(code,name,description)
values('LOCAL_PREVIEW','Kho mẫu local','Dữ liệu giả để xem giao diện, không kết nối API bán hàng.')
on conflict(code) do nothing;

with samples(slug,name,category,price,stock,input_mode) as (values
  ('preview-chatgpt-plus','ChatGPT Plus - 1 tháng','AI',99000,12,'NONE'),
  ('preview-gemini-pro','Gemini Pro - 1 tháng','AI',79000,8,'EMAIL'),
  ('preview-capcut-pro','CapCut Pro - 30 ngày','Design',39000,20,'NONE'),
  ('preview-canva-pro','Canva Pro - 1 năm','Design',149000,6,'NONE'),
  ('preview-netflix','Netflix Premium - 1 tháng','Streaming',69000,0,'NONE'),
  ('preview-youtube','YouTube Premium - 1 tháng','Streaming',35000,5,'NONE')
)
insert into private.provider_products(provider_id,external_product_id,name,raw_data)
select p.id,s.slug,s.name,jsonb_build_object('category',s.category,'stock',s.stock,'preview_price',s.price,'preview_input_mode',s.input_mode)
from samples s cross join private.providers p where p.code='LOCAL_PREVIEW'
on conflict(provider_id,external_product_id) do nothing;

insert into public.shop_products(provider_product_id,slug,name,description,sell_price,compare_at_price,support_level,warranty_policy,checkout_input_mode)
select pp.id,pp.external_product_id,pp.name,
  'Sản phẩm mẫu để xem giao diện local. Giá và số lượng là dữ liệu minh họa; không dùng để mua hàng thật.',
  (pp.raw_data->>'preview_price')::numeric,(pp.raw_data->>'preview_price')::numeric+20000,
  'Hỗ trợ trong thời gian sử dụng','Bảo hành theo thời hạn gói mẫu',pp.raw_data->>'preview_input_mode'
from private.provider_products pp join private.providers p on p.id=pp.provider_id where p.code='LOCAL_PREVIEW'
on conflict(slug) do nothing;

insert into private.product_inventory_items(shop_product_id)
select sp.id from public.shop_products sp join private.provider_products pp on pp.id=sp.provider_product_id
join private.providers p on p.id=pp.provider_id
cross join lateral generate_series(1,(pp.raw_data->>'stock')::int) n
where p.code='LOCAL_PREVIEW' and not exists(select 1 from private.product_inventory_items i where i.shop_product_id=sp.id);

insert into private.settings(key,value) values
  ('catalog_revision','"local-ui-preview-v1"'),
  ('allow_new_orders','true'),
  ('featured_product_ids',(select coalesce(jsonb_agg(id::text),'[]'::jsonb) from public.shop_products where slug='preview-chatgpt-plus'))
on conflict(key) do nothing;

grant usage on schema public to app_runtime;
-- Empty customer order history can be reviewed alongside the local storefront.
alter table private.orders add column if not exists customer_id uuid references private.customers(id);
alter table private.orders add column if not exists shop_product_id uuid references public.shop_products(id);
grant select on public.shop_products,private.providers,private.provider_products,private.settings,private.product_inventory_items to app_runtime;
