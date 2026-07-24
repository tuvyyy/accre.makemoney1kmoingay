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

alter table orders add column if not exists shop_product_id uuid references shop_products(id) on delete set null;
alter table orders add column if not exists provider_product_id uuid references provider_products(id) on delete set null;
alter table orders add column if not exists provider_id uuid references providers(id) on delete set null;
alter table orders add column if not exists external_product_id text;
alter table orders add column if not exists warranty_policy_snapshot text;
alter table orders add column if not exists delivery_data jsonb;
alter table orders add column if not exists api_result jsonb;
alter table orders add column if not exists note text;

create index if not exists orders_shop_product_id_idx on orders(shop_product_id);
create index if not exists orders_provider_product_id_idx on orders(provider_product_id);
create index if not exists orders_provider_id_idx on orders(provider_id);

alter table payment_events enable row level security;
alter table order_events enable row level security;
alter table api_logs enable row level security;
alter table orders enable row level security;

drop policy if exists "No public payment events access" on payment_events;
drop policy if exists "No public order events access" on order_events;
drop policy if exists "No public api logs access" on api_logs;
drop policy if exists "No public orders access" on orders;
