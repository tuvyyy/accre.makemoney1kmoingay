begin;

create table private.telegram_checkouts (
  id uuid primary key default gen_random_uuid(),
  telegram_user_id bigint not null check (telegram_user_id > 0),
  chat_id bigint not null,
  telegram_username text,
  shop_product_id uuid not null references public.shop_products(id) on delete restrict,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'PROCESSING', 'ORDER_CREATED', 'FAILED', 'CANCELLED')),
  order_id uuid references private.orders(id) on delete restrict,
  order_code text,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint telegram_checkouts_username_length check (
    telegram_username is null or char_length(telegram_username) <= 64
  ),
  constraint telegram_checkouts_order_consistency check (
    (status = 'ORDER_CREATED' and order_id is not null and order_code is not null)
    or (status <> 'ORDER_CREATED' and order_id is null and order_code is null)
  )
);

create unique index telegram_checkouts_active_product_idx
  on private.telegram_checkouts(telegram_user_id, shop_product_id)
  where status in ('PENDING', 'PROCESSING');

create unique index telegram_checkouts_order_id_idx
  on private.telegram_checkouts(order_id)
  where order_id is not null;

create index telegram_checkouts_user_created_idx
  on private.telegram_checkouts(telegram_user_id, created_at desc);

create table private.telegram_order_links (
  id uuid primary key default gen_random_uuid(),
  checkout_id uuid not null unique references private.telegram_checkouts(id) on delete restrict,
  order_id uuid not null unique references private.orders(id) on delete restrict,
  order_code text not null unique,
  telegram_user_id bigint not null check (telegram_user_id > 0),
  chat_id bigint not null,
  telegram_username text,
  created_at timestamptz not null default now(),
  constraint telegram_order_links_username_length check (
    telegram_username is null or char_length(telegram_username) <= 64
  )
);

create index telegram_order_links_user_created_idx
  on private.telegram_order_links(telegram_user_id, created_at desc);

create or replace function private.touch_telegram_checkout_updated_at()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger telegram_checkouts_touch_updated_at
before update on private.telegram_checkouts
for each row execute function private.touch_telegram_checkout_updated_at();

revoke all on table private.telegram_checkouts from public, anon, authenticated;
revoke all on table private.telegram_order_links from public, anon, authenticated;
grant select, insert, update on table private.telegram_checkouts to app_runtime;
grant select, insert, update on table private.telegram_order_links to app_runtime;

alter table private.telegram_checkouts enable row level security;
alter table private.telegram_order_links enable row level security;

create policy app_runtime_all on private.telegram_checkouts
  for all to app_runtime using (true) with check (true);

create policy app_runtime_all on private.telegram_order_links
  for all to app_runtime using (true) with check (true);

comment on table private.telegram_checkouts is
  'Short-lived Telegram purchase intents used only for confirm idempotency.';
comment on table private.telegram_order_links is
  'Server-side Telegram user ownership links for existing commerce orders.';

commit;
