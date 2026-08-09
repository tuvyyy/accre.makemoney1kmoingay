begin;

create table if not exists private.visitors (
  id uuid primary key default gen_random_uuid(),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  first_landing_path text,
  first_referrer text,
  created_at timestamptz not null default now()
);

create table if not exists private.visitor_sessions (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null references private.visitors(id) on delete cascade,
  customer_id uuid references private.customers(id) on delete set null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  ip_hash text,
  user_agent_hash text,
  device_type text not null default 'UNKNOWN',
  browser text not null default 'Unknown',
  os text not null default 'Unknown',
  landing_path text,
  referrer text,
  is_bot boolean not null default false,
  created_at timestamptz not null default now()
);

alter table private.orders
  add column if not exists visitor_id uuid references private.visitors(id) on delete set null,
  add column if not exists visitor_session_id uuid references private.visitor_sessions(id) on delete set null;

create table if not exists private.activity_events (
  id bigint generated always as identity primary key,
  visitor_id uuid not null references private.visitors(id) on delete cascade,
  session_id uuid not null references private.visitor_sessions(id) on delete cascade,
  customer_id uuid references private.customers(id) on delete set null,
  event_type text not null,
  path text,
  shop_product_id uuid references public.shop_products(id) on delete set null,
  order_id uuid references private.orders(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  constraint activity_events_type_check check (event_type in (
    'PAGE_VIEW', 'PRODUCT_VIEW', 'BUY_CLICK', 'CHECKOUT_VIEW',
    'CHECKOUT_STARTED', 'ORDER_CREATED', 'PAYMENT_VIEW', 'PAYMENT_SUCCESS'
  ))
);

alter table private.audit_logs
  add column if not exists auth_session_id uuid,
  add column if not exists visitor_id uuid references private.visitors(id) on delete set null,
  add column if not exists visitor_session_id uuid references private.visitor_sessions(id) on delete set null,
  add column if not exists request_id text,
  add column if not exists entity_type text,
  add column if not exists entity_id text,
  add column if not exists user_agent_hash text;

create index if not exists visitor_sessions_visitor_last_seen_idx
  on private.visitor_sessions(visitor_id, last_seen_at desc);
create index if not exists visitor_sessions_customer_started_idx
  on private.visitor_sessions(customer_id, started_at desc) where customer_id is not null;
create index if not exists visitor_sessions_started_idx
  on private.visitor_sessions(started_at desc);

create index if not exists activity_events_occurred_idx
  on private.activity_events(occurred_at desc);
create index if not exists activity_events_visitor_occurred_idx
  on private.activity_events(visitor_id, occurred_at desc);
create index if not exists activity_events_session_occurred_idx
  on private.activity_events(session_id, occurred_at desc);
create index if not exists activity_events_customer_occurred_idx
  on private.activity_events(customer_id, occurred_at desc) where customer_id is not null;
create index if not exists activity_events_type_occurred_idx
  on private.activity_events(event_type, occurred_at desc);
create index if not exists activity_events_order_idx
  on private.activity_events(order_id) where order_id is not null;
create index if not exists activity_events_product_occurred_idx
  on private.activity_events(shop_product_id, occurred_at desc) where shop_product_id is not null;

create index if not exists orders_visitor_idx
  on private.orders(visitor_id) where visitor_id is not null;
create index if not exists orders_visitor_session_idx
  on private.orders(visitor_session_id) where visitor_session_id is not null;
create index if not exists audit_logs_visitor_created_idx
  on private.audit_logs(visitor_id, created_at desc) where visitor_id is not null;
create index if not exists audit_logs_entity_created_idx
  on private.audit_logs(entity_type, entity_id, created_at desc)
  where entity_type is not null and entity_id is not null;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['visitors', 'visitor_sessions', 'activity_events']
  loop
    execute format('revoke all on table private.%I from public, anon, authenticated', table_name);
    execute format('grant select, insert, update, delete on table private.%I to app_runtime', table_name);
    execute format('alter table private.%I enable row level security', table_name);
    execute format('drop policy if exists app_runtime_all on private.%I', table_name);
    execute format('create policy app_runtime_all on private.%I for all to app_runtime using (true) with check (true)', table_name);
  end loop;
end $$;

revoke all on all sequences in schema private from public, anon, authenticated;
grant usage, select on all sequences in schema private to app_runtime;

commit;
