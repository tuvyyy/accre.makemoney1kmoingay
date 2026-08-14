begin;

create table private.telegram_users (
  telegram_user_id bigint primary key check (telegram_user_id > 0),
  chat_id bigint not null,
  username text,
  first_name text,
  last_name text,
  notifications_enabled boolean not null default true,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint telegram_users_username_length check (username is null or char_length(username) <= 64),
  constraint telegram_users_name_length check (
    (first_name is null or char_length(first_name) <= 128)
    and (last_name is null or char_length(last_name) <= 128)
  )
);

insert into private.telegram_users (
  telegram_user_id, chat_id, username, created_at, last_seen_at
)
select distinct on (link.telegram_user_id)
  link.telegram_user_id,
  link.chat_id,
  link.telegram_username,
  link.created_at,
  link.created_at
from private.telegram_order_links link
order by link.telegram_user_id, link.created_at desc
on conflict (telegram_user_id) do nothing;

create table private.telegram_subscriptions (
  telegram_user_id bigint not null references private.telegram_users(telegram_user_id) on delete cascade,
  shop_product_id uuid not null references public.shop_products(id) on delete cascade,
  notify_restock boolean not null default true,
  notify_price boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (telegram_user_id, shop_product_id)
);

create table private.notification_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in (
    'PAYMENT_SUCCESS', 'ORDER_PROCESSING', 'ORDER_DELIVERED', 'ORDER_FAILED',
    'PRODUCT_OUT_OF_STOCK', 'PRODUCT_BACK_IN_STOCK', 'ADMIN_BROADCAST'
  )),
  shop_product_id uuid references public.shop_products(id) on delete set null,
  order_code text,
  dedupe_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint notification_events_dedupe_length check (char_length(dedupe_key) between 1 and 240),
  constraint notification_events_payload_object check (jsonb_typeof(payload) = 'object')
);

create index notification_events_created_idx on private.notification_events(created_at desc);
create index notification_events_order_idx on private.notification_events(order_code) where order_code is not null;
create index notification_events_product_idx on private.notification_events(shop_product_id) where shop_product_id is not null;

create table private.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references private.notification_events(id) on delete cascade,
  telegram_user_id bigint references private.telegram_users(telegram_user_id) on delete set null,
  chat_id bigint not null,
  status text not null default 'PENDING' check (status in (
    'PENDING', 'PROCESSING', 'RETRY', 'SENT', 'FAILED', 'BLOCKED'
  )),
  attempts integer not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, chat_id),
  constraint notification_deliveries_error_length check (last_error is null or char_length(last_error) <= 500)
);

create index notification_deliveries_claim_idx
  on private.notification_deliveries(status, next_attempt_at, created_at)
  where status in ('PENDING', 'RETRY', 'PROCESSING');
create index notification_deliveries_user_idx
  on private.notification_deliveries(telegram_user_id, created_at desc)
  where telegram_user_id is not null;

create table private.telegram_product_stock_state (
  shop_product_id uuid primary key references public.shop_products(id) on delete cascade,
  stock_state text not null check (stock_state in ('AVAILABLE', 'OUT_OF_STOCK')),
  transition_seq bigint not null default 0 check (transition_seq >= 0),
  observed_at timestamptz not null default now()
);

create or replace function private.touch_notification_delivery_updated_at()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger notification_deliveries_touch_updated_at
before update on private.notification_deliveries
for each row execute function private.touch_notification_delivery_updated_at();

create or replace function private.enqueue_telegram_order_notification(
  target_order private.orders,
  target_event_type text
)
returns void
language plpgsql
set search_path = private, public, pg_temp
as $$
declare
  event_id uuid;
begin
  if target_event_type not in ('PAYMENT_SUCCESS', 'ORDER_PROCESSING', 'ORDER_DELIVERED', 'ORDER_FAILED') then
    return;
  end if;

  insert into private.notification_events (
    event_type, shop_product_id, order_code, dedupe_key, payload
  )
  select
    target_event_type,
    target_order.shop_product_id,
    target_order.order_code,
    'order:' || target_order.order_code || ':' || target_event_type,
    jsonb_build_object('order_code', target_order.order_code)
  from private.telegram_order_links link
  where link.order_id = target_order.id
  on conflict (dedupe_key) do nothing
  returning id into event_id;

  if event_id is null then
    return;
  end if;

  insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
  select event_id, link.telegram_user_id, link.chat_id
  from private.telegram_order_links link
  join private.telegram_users telegram_user
    on telegram_user.telegram_user_id = link.telegram_user_id
  where link.order_id = target_order.id
    and telegram_user.notifications_enabled
    and not telegram_user.is_blocked
  on conflict (event_id, chat_id) do nothing;
end;
$$;

create or replace function private.capture_telegram_order_transition()
returns trigger
language plpgsql
set search_path = private, public, pg_temp
as $$
begin
  if old.payment_status is distinct from 'PAID' and new.payment_status = 'PAID' then
    perform private.enqueue_telegram_order_notification(new, 'PAYMENT_SUCCESS');
  end if;

  if old.status is distinct from new.status then
    if new.status in ('DANG_XU_LY', 'DANG_GOI_API', 'CHO_XU_LY_THU_CONG') then
      perform private.enqueue_telegram_order_notification(new, 'ORDER_PROCESSING');
    elsif new.status = 'DA_GIAO_HANG' then
      perform private.enqueue_telegram_order_notification(new, 'ORDER_DELIVERED');
    elsif new.status = 'LOI_API' then
      perform private.enqueue_telegram_order_notification(new, 'ORDER_FAILED');
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_capture_telegram_notification
after update of payment_status, status on private.orders
for each row execute function private.capture_telegram_order_transition();

create or replace function private.refresh_telegram_stock_transitions(target_provider_id uuid)
returns integer
language plpgsql
set search_path = private, public, pg_temp
as $$
declare
  product record;
  previous_state text;
  next_sequence bigint;
  event_id uuid;
  event_count integer := 0;
  event_type text;
begin
  for product in
    select
      shop_product.id as shop_product_id,
      case
        when lower(coalesce(provider_product.raw_data->>'api_enabled', 'true')) = 'false' then null
        when not provider_product.is_active then 'OUT_OF_STOCK'
        when coalesce(
          provider_product.raw_data->>'stock',
          provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available',
          provider_product.raw_data->>'available',
          ''
        ) ~ '^-?[0-9]+([.][0-9]+)?$'
          and coalesce(
            provider_product.raw_data->>'stock',
            provider_product.raw_data->>'quantity',
            provider_product.raw_data->'stats'->>'available',
            provider_product.raw_data->>'available'
          )::numeric <= 0 then 'OUT_OF_STOCK'
        when lower(coalesce(
          provider_product.raw_data->>'inStock',
          provider_product.raw_data->>'in_stock',
          provider_product.raw_data->>'available',
          ''
        )) = 'false' then 'OUT_OF_STOCK'
        when shop_product.is_active and (
          coalesce(
            provider_product.raw_data->>'stock',
            provider_product.raw_data->>'quantity',
            provider_product.raw_data->'stats'->>'available',
            provider_product.raw_data->>'available',
            ''
          ) ~ '^-?[0-9]+([.][0-9]+)?$'
          or lower(coalesce(
            provider_product.raw_data->>'inStock',
            provider_product.raw_data->>'in_stock',
            provider_product.raw_data->>'available',
            ''
          )) = 'true'
        ) then 'AVAILABLE'
        else null
      end as stock_state
    from private.provider_products provider_product
    join public.shop_products shop_product
      on shop_product.provider_product_id = provider_product.id
    where provider_product.provider_id = target_provider_id
  loop
    if product.stock_state is null then
      continue;
    end if;

    select stock_state into previous_state
    from private.telegram_product_stock_state
    where shop_product_id = product.shop_product_id
    for update;

    if not found then
      insert into private.telegram_product_stock_state (shop_product_id, stock_state)
      values (product.shop_product_id, product.stock_state)
      on conflict (shop_product_id) do nothing;
      continue;
    end if;

    if previous_state = product.stock_state then
      update private.telegram_product_stock_state
      set observed_at = now()
      where shop_product_id = product.shop_product_id;
      continue;
    end if;

    update private.telegram_product_stock_state
    set stock_state = product.stock_state,
        transition_seq = transition_seq + 1,
        observed_at = now()
    where shop_product_id = product.shop_product_id
    returning transition_seq into next_sequence;

    event_type := case product.stock_state
      when 'AVAILABLE' then 'PRODUCT_BACK_IN_STOCK'
      else 'PRODUCT_OUT_OF_STOCK'
    end;

    event_id := null;

    insert into private.notification_events (
      event_type, shop_product_id, dedupe_key, payload
    ) values (
      event_type,
      product.shop_product_id,
      'stock:' || product.shop_product_id || ':' || next_sequence || ':' || event_type,
      jsonb_build_object('stock_state', product.stock_state)
    )
    on conflict (dedupe_key) do nothing
    returning id into event_id;

    if event_id is not null then
      insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
      select event_id, subscription.telegram_user_id, telegram_user.chat_id
      from private.telegram_subscriptions subscription
      join private.telegram_users telegram_user
        on telegram_user.telegram_user_id = subscription.telegram_user_id
      where subscription.shop_product_id = product.shop_product_id
        and subscription.notify_restock
        and telegram_user.notifications_enabled
        and not telegram_user.is_blocked
      on conflict (event_id, chat_id) do nothing;
      event_count := event_count + 1;
    end if;
  end loop;

  return event_count;
end;
$$;

revoke all on table private.telegram_users from public, anon, authenticated;
revoke all on table private.telegram_subscriptions from public, anon, authenticated;
revoke all on table private.notification_events from public, anon, authenticated;
revoke all on table private.notification_deliveries from public, anon, authenticated;
revoke all on table private.telegram_product_stock_state from public, anon, authenticated;

grant select, insert, update on table private.telegram_users to app_runtime;
grant select, insert, update, delete on table private.telegram_subscriptions to app_runtime;
grant select, insert on table private.notification_events to app_runtime;
grant select, insert, update on table private.notification_deliveries to app_runtime;
grant select, insert, update on table private.telegram_product_stock_state to app_runtime;
grant execute on function private.refresh_telegram_stock_transitions(uuid) to app_runtime;

alter table private.telegram_users enable row level security;
alter table private.telegram_subscriptions enable row level security;
alter table private.notification_events enable row level security;
alter table private.notification_deliveries enable row level security;
alter table private.telegram_product_stock_state enable row level security;

create policy app_runtime_all on private.telegram_users
  for all to app_runtime using (true) with check (true);
create policy app_runtime_all on private.telegram_subscriptions
  for all to app_runtime using (true) with check (true);
create policy app_runtime_all on private.notification_events
  for all to app_runtime using (true) with check (true);
create policy app_runtime_all on private.notification_deliveries
  for all to app_runtime using (true) with check (true);
create policy app_runtime_all on private.telegram_product_stock_state
  for all to app_runtime using (true) with check (true);

comment on table private.telegram_users is 'Private-chat Telegram users registered by verified bot updates.';
comment on table private.telegram_subscriptions is 'Per-product Telegram notification preferences.';
comment on table private.notification_events is 'Safe, deduplicated Telegram notification outbox events.';
comment on table private.notification_deliveries is 'Operational delivery queue; never contains bot tokens or delivery credentials.';
comment on table private.telegram_product_stock_state is 'Normalized stock snapshots used only for transition detection.';

commit;
