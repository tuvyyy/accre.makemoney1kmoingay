alter table orders add column if not exists payment_provider text;
alter table orders add column if not exists payment_status text default 'PENDING';
alter table orders add column if not exists payos_order_code bigint;
alter table orders add column if not exists payos_checkout_url text;
alter table orders add column if not exists payos_qr_code text;
alter table orders add column if not exists payos_payment_link_id text;
alter table orders add column if not exists paid_amount numeric(12,2);
alter table orders add column if not exists paid_at timestamptz;
alter table orders add column if not exists payment_raw jsonb;

create unique index if not exists orders_payos_order_code_unique_idx
on orders(payos_order_code)
where payos_order_code is not null;

create index if not exists orders_payment_provider_idx on orders(payment_provider);
create index if not exists orders_payment_status_idx on orders(payment_status);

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

alter table payment_events add column if not exists payos_order_code bigint;

create index if not exists payment_events_provider_code_idx on payment_events(provider_code);
create index if not exists payment_events_transaction_id_idx on payment_events(transaction_id);
create index if not exists payment_events_order_code_idx on payment_events(order_code);
create index if not exists payment_events_payos_order_code_idx on payment_events(payos_order_code);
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

alter table payment_events enable row level security;
alter table order_events enable row level security;
alter table orders enable row level security;

drop policy if exists "No public payment events access" on payment_events;
drop policy if exists "No public order events access" on order_events;
drop policy if exists "No public orders access" on orders;
