create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'provider_type') then
    create type provider_type as enum ('API', 'MANUAL');
  end if;

  if not exists (select 1 from pg_type where typname = 'fulfillment_type') then
    create type fulfillment_type as enum ('API', 'MANUAL');
  end if;

  if not exists (select 1 from pg_type where typname = 'order_status') then
    create type order_status as enum (
      'CHO_THANH_TOAN',
      'DA_THANH_TOAN',
      'DANG_XU_LY',
      'DANG_GOI_API',
      'DA_GIAO_HANG',
      'LOI_API',
      'CHO_XU_LY_THU_CONG',
      'DA_HUY',
      'DA_HOAN_TIEN'
    );
  end if;
end $$;

create table if not exists providers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  type provider_type not null default 'API',
  base_url text,
  api_key_env_name text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references providers(id) on delete set null,
  external_product_id text,
  name text not null,
  slug text not null unique,
  description text,
  category text,
  image_url text,
  cost_price numeric(12,2) not null default 0,
  sell_price numeric(12,2) not null default 0,
  stock_status text not null default 'AVAILABLE',
  fulfillment_type fulfillment_type not null default 'API',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_provider_id_idx on products(provider_id);
create index if not exists products_slug_idx on products(slug);
create index if not exists products_is_active_idx on products(is_active);
create index if not exists products_category_idx on products(category);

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

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  customer_id uuid references customers(id) on delete set null,
  customer_name text not null,
  customer_contact text not null,
  customer_note text,
  product_id uuid references products(id) on delete set null,
  shop_product_id uuid references shop_products(id) on delete set null,
  provider_product_id uuid references provider_products(id) on delete set null,
  provider_id uuid references providers(id) on delete set null,
  external_product_id text,
  product_name text not null,
  sell_price numeric(12,2) not null default 0,
  cost_price numeric(12,2) not null default 0,
  profit numeric(12,2) generated always as (sell_price - cost_price) stored,
  warranty_policy_snapshot text,
  payment_content text not null,
  status order_status not null default 'CHO_THANH_TOAN',
  fulfillment_type fulfillment_type not null default 'API',
  delivery_data jsonb,
  api_result jsonb,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_order_code_idx on orders(order_code);
create index if not exists orders_status_idx on orders(status);
create index if not exists orders_created_at_idx on orders(created_at);
create index if not exists orders_product_id_idx on orders(product_id);
create index if not exists orders_shop_product_id_idx on orders(shop_product_id);
create index if not exists orders_provider_product_id_idx on orders(provider_product_id);
create index if not exists orders_provider_id_idx on orders(provider_id);
create index if not exists orders_customer_id_idx on orders(customer_id);

create table if not exists api_logs (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references providers(id) on delete set null,
  order_id uuid references orders(id) on delete set null,
  action text not null,
  request_data jsonb,
  response_data jsonb,
  status text not null,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists api_logs_provider_id_idx on api_logs(provider_id);
create index if not exists api_logs_order_id_idx on api_logs(order_id);
create index if not exists api_logs_created_at_idx on api_logs(created_at);

create table if not exists payment_events (
  id uuid primary key default gen_random_uuid(),
  provider_code text not null,
  transaction_id text,
  order_code text,
  amount numeric(12,2) not null default 0,
  description text,
  raw_payload jsonb,
  matched_order_id uuid references orders(id) on delete set null,
  status text not null,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists payment_events_provider_code_idx on payment_events(provider_code);
create index if not exists payment_events_transaction_id_idx on payment_events(transaction_id);
create index if not exists payment_events_order_code_idx on payment_events(order_code);
create index if not exists payment_events_status_idx on payment_events(status);
create index if not exists payment_events_created_at_idx on payment_events(created_at);

create unique index if not exists payment_events_provider_transaction_unique_idx
on payment_events(provider_code, transaction_id)
where transaction_id is not null;

create table if not exists order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  order_code text not null,
  action text not null,
  old_status order_status,
  new_status order_status,
  note text,
  actor text default 'SYSTEM',
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists order_events_order_id_idx on order_events(order_id);
create index if not exists order_events_order_code_idx on order_events(order_code);
create index if not exists order_events_created_at_idx on order_events(created_at);

create table if not exists settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_at timestamptz not null default now()
);

create table if not exists admin_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text,
  role text not null default 'ADMIN',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists update_providers_updated_at on providers;
create trigger update_providers_updated_at
before update on providers
for each row execute function update_updated_at_column();

drop trigger if exists update_products_updated_at on products;
create trigger update_products_updated_at
before update on products
for each row execute function update_updated_at_column();

drop trigger if exists update_provider_products_updated_at on provider_products;
create trigger update_provider_products_updated_at
before update on provider_products
for each row execute function update_updated_at_column();

drop trigger if exists update_shop_products_updated_at on shop_products;
create trigger update_shop_products_updated_at
before update on shop_products
for each row execute function update_updated_at_column();

drop trigger if exists update_orders_updated_at on orders;
create trigger update_orders_updated_at
before update on orders
for each row execute function update_updated_at_column();

drop trigger if exists update_settings_updated_at on settings;
create trigger update_settings_updated_at
before update on settings
for each row execute function update_updated_at_column();

drop trigger if exists update_admin_users_updated_at on admin_users;
create trigger update_admin_users_updated_at
before update on admin_users
for each row execute function update_updated_at_column();

insert into providers (
  name,
  code,
  type,
  base_url,
  api_key_env_name,
  description,
  is_active
) values
  (
    'Sumistore',
    'SUMISTORE',
    'API',
    'https://sumistore.me',
    'SUMISTORE_API_KEY',
    'Nguồn hàng API Sumistore.',
    true
  ),
  (
    'HatDeShop',
    'HATDE',
    'API',
    'https://hatdeshop.store/openapi/v1',
    'HATDE_API_KEY',
    'Nguồn hàng Kho riêng HatDeShop Open API.',
    true
  ),
  (
    'CanBoSo',
    'CANBOSO',
    'API',
    'https://canboso.com',
    'CANBOSO_API_KEY',
    'Nguồn hàng Buyer API CanBoSo.',
    true
  ),
  (
    'BlackHatWorld',
    'BLACKHATWORLD',
    'API',
    'http://ec2-54-255-237-146.ap-southeast-1.compute.amazonaws.com:3002',
    'BUYER_API_KEY',
    'Nguồn hàng Developer Buyer API BlackHatWorld.',
    true
  ),
  (
    'Hsoulz AIShopbot',
    'HSOULZ',
    'API',
    '',
    'HSOULZ_API_KEY',
    'Nguồn hàng Hsoulz AIShopbot Buyer API.',
    true
  ),
  (
    'Nguồn khác',
    'API_B',
    'API',
    'https://example.com/api-b',
    'API_B_KEY',
    'Nguồn hàng API dự phòng để kiểm thử kiến trúc đa provider.',
    true
  ),
  (
    'Hàng thủ công',
    'MANUAL',
    'MANUAL',
    null,
    null,
    'Nguồn xử lý thủ công cho sản phẩm chưa có API.',
    true
  )
on conflict (code) do update set
  name = excluded.name,
  type = excluded.type,
  base_url = excluded.base_url,
  api_key_env_name = excluded.api_key_env_name,
  description = excluded.description,
  is_active = excluded.is_active;

insert into settings (key, value, description) values
  ('maintenance_mode', 'false'::jsonb, 'Bật hoặc tắt chế độ bảo trì toàn shop.'),
  (
    'maintenance_message',
    to_jsonb('Shop đang hoạt động bình thường'::text),
    'Thông báo hiển thị khi shop bảo trì.'
  ),
  ('allow_new_orders', 'true'::jsonb, 'Cho phép khách tạo đơn mới.'),
  ('allow_order_lookup', 'true'::jsonb, 'Cho phép khách tra cứu đơn hàng.'),
  ('payment_bank_name', to_jsonb('MBBank'::text), 'Tên ngân hàng nhận chuyển khoản.'),
  ('payment_bank_code', to_jsonb('MB'::text), 'Mã ngân hàng dùng cho VietQR.'),
  (
    'payment_account_number',
    to_jsonb('0123456789'::text),
    'Số tài khoản nhận chuyển khoản.'
  ),
  (
    'payment_account_name',
    to_jsonb('NGUYEN VAN A'::text),
    'Tên chủ tài khoản nhận chuyển khoản.'
  ),
  (
    'payment_qr_note',
    to_jsonb('Vui lòng chuyển khoản đúng nội dung mã đơn'::text),
    'Ghi chú hiển thị ở box thanh toán.'
  )
on conflict (key) do update set
  value = excluded.value,
  description = excluded.description;

alter table providers enable row level security;
alter table products enable row level security;
alter table provider_products enable row level security;
alter table shop_products enable row level security;
alter table customers enable row level security;
alter table orders enable row level security;
alter table api_logs enable row level security;
alter table payment_events enable row level security;
alter table order_events enable row level security;
alter table settings enable row level security;
alter table admin_users enable row level security;

drop policy if exists "Public can read active products" on products;
drop policy if exists "Public can read active shop products" on shop_products;
drop policy if exists "No public provider access" on providers;
drop policy if exists "No public products access" on products;
drop policy if exists "No public provider products access" on provider_products;
drop policy if exists "No public customers access" on customers;
drop policy if exists "No public orders access" on orders;
drop policy if exists "No public api logs access" on api_logs;
drop policy if exists "No public payment events access" on payment_events;
drop policy if exists "No public order events access" on order_events;
drop policy if exists "No public settings access" on settings;
drop policy if exists "No public admin users access" on admin_users;

revoke all on table providers from anon, authenticated;
revoke all on table products from anon, authenticated;
revoke all on table provider_products from anon, authenticated;
revoke all on table shop_products from anon, authenticated;
revoke all on table customers from anon, authenticated;
revoke all on table orders from anon, authenticated;
revoke all on table api_logs from anon, authenticated;
revoke all on table payment_events from anon, authenticated;
revoke all on table order_events from anon, authenticated;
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
