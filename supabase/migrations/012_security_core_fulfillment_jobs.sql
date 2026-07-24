create table if not exists fulfillment_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  order_code text not null,
  provider_code text,
  status text not null default 'PENDING',
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  locked_at timestamptz,
  locked_by text,
  last_error text,
  metadata jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fulfillment_jobs_order_id_idx on fulfillment_jobs(order_id);
create index if not exists fulfillment_jobs_order_code_idx on fulfillment_jobs(order_code);
create index if not exists fulfillment_jobs_status_idx on fulfillment_jobs(status);
create index if not exists fulfillment_jobs_created_at_idx on fulfillment_jobs(created_at);

create unique index if not exists fulfillment_jobs_one_active_per_order
on fulfillment_jobs(order_id)
where status in ('PENDING', 'PROCESSING', 'SUCCESS');

alter table fulfillment_jobs enable row level security;
drop policy if exists "No public fulfillment jobs access" on fulfillment_jobs;

delete from payment_events
where matched_order_id in (
  select id from orders
  where delivery_data::text ilike '%demo-ui@example.com%'
     or delivery_data::text ilike '%không phải hàng thật%'
     or delivery_data::text ilike '%khong phai hang that%'
);

delete from orders
where delivery_data::text ilike '%demo-ui@example.com%'
   or delivery_data::text ilike '%không phải hàng thật%'
   or delivery_data::text ilike '%khong phai hang that%'
