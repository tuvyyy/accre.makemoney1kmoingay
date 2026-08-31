begin;

create table if not exists private.admin_alert_events (
  id uuid primary key default gen_random_uuid(),
  alert_type text not null check (alert_type in (
    'ORDER_ATTENTION',
    'FULFILLMENT_FAILED',
    'PAYMENT_LATE',
    'LOW_STOCK'
  )),
  severity text not null check (severity in ('INFO', 'WARNING', 'CRITICAL')),
  order_id uuid references private.orders(id) on delete set null,
  shop_product_id uuid references public.shop_products(id) on delete set null,
  dedupe_key text not null unique,
  title text not null,
  message text not null,
  action_path text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint admin_alert_events_dedupe_length
    check (char_length(dedupe_key) between 1 and 240),
  constraint admin_alert_events_title_length
    check (char_length(title) between 1 and 160),
  constraint admin_alert_events_message_length
    check (char_length(message) between 1 and 1200),
  constraint admin_alert_events_action_path
    check (action_path ~ '^/admin(?:/|$)' and char_length(action_path) <= 500),
  constraint admin_alert_events_payload_object
    check (jsonb_typeof(payload) = 'object'),
  constraint admin_alert_events_one_entity
    check (num_nonnulls(order_id, shop_product_id) = 1)
);

create index if not exists admin_alert_events_created_idx
  on private.admin_alert_events (created_at desc, id desc);
create index if not exists admin_alert_events_order_idx
  on private.admin_alert_events (order_id, created_at desc)
  where order_id is not null;
create index if not exists admin_alert_events_product_idx
  on private.admin_alert_events (shop_product_id, created_at desc)
  where shop_product_id is not null;

create table if not exists private.admin_alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references private.admin_alert_events(id) on delete cascade,
  channel text not null check (channel in ('TELEGRAM', 'EMAIL')),
  recipient text not null,
  status text not null default 'PENDING' check (status in (
    'PENDING', 'PROCESSING', 'RETRY', 'SENT', 'FAILED'
  )),
  attempts integer not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, channel, recipient),
  constraint admin_alert_deliveries_recipient_length
    check (char_length(recipient) between 1 and 320),
  constraint admin_alert_deliveries_error_length
    check (last_error is null or char_length(last_error) <= 500),
  constraint admin_alert_deliveries_provider_id_length
    check (provider_message_id is null or char_length(provider_message_id) <= 240)
);

create index if not exists admin_alert_deliveries_claim_idx
  on private.admin_alert_deliveries (status, next_attempt_at, created_at)
  where status in ('PENDING', 'RETRY', 'PROCESSING');

-- Low-stock alerts are transition based. A product only alerts once while it
-- remains at or below the threshold, then rearms after stock recovers.
create table if not exists private.admin_alert_stock_state (
  shop_product_id uuid primary key references public.shop_products(id) on delete cascade,
  last_quantity integer not null check (last_quantity >= 0),
  is_low_stock boolean not null,
  low_stock_episode bigint not null default 0 check (low_stock_episode >= 0),
  observed_at timestamptz not null default now()
);

create or replace function private.touch_admin_alert_delivery()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists admin_alert_deliveries_touch_updated_at
  on private.admin_alert_deliveries;
create trigger admin_alert_deliveries_touch_updated_at
before update on private.admin_alert_deliveries
for each row execute function private.touch_admin_alert_delivery();

revoke all on table private.admin_alert_events from public, anon, authenticated;
revoke all on table private.admin_alert_deliveries from public, anon, authenticated;
revoke all on table private.admin_alert_stock_state from public, anon, authenticated;
revoke all on table private.admin_alert_events from app_runtime;
revoke all on table private.admin_alert_deliveries from app_runtime;
revoke all on table private.admin_alert_stock_state from app_runtime;
revoke all on function private.touch_admin_alert_delivery() from public, anon, authenticated;

grant select, insert on table private.admin_alert_events to app_runtime;
grant select, insert, update on table private.admin_alert_deliveries to app_runtime;
grant select, insert, update on table private.admin_alert_stock_state to app_runtime;

alter table private.admin_alert_events enable row level security;
alter table private.admin_alert_deliveries enable row level security;
alter table private.admin_alert_stock_state enable row level security;

drop policy if exists app_runtime_all on private.admin_alert_events;
create policy app_runtime_all on private.admin_alert_events
  for all to app_runtime using (true) with check (true);
drop policy if exists app_runtime_all on private.admin_alert_deliveries;
create policy app_runtime_all on private.admin_alert_deliveries
  for all to app_runtime using (true) with check (true);
drop policy if exists app_runtime_all on private.admin_alert_stock_state;
create policy app_runtime_all on private.admin_alert_stock_state
  for all to app_runtime using (true) with check (true);

comment on table private.admin_alert_events is
  'Deduplicated operational incidents that require proactive admin notification.';
comment on table private.admin_alert_deliveries is
  'Independent Telegram and email delivery attempts for each admin incident.';
comment on table private.admin_alert_stock_state is
  'Rearms low-stock alerts only after a product stock quantity recovers above the threshold.';

commit;
