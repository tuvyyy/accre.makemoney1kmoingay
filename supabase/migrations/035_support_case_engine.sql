begin;

create table private.support_cases (
  id uuid primary key default gen_random_uuid(),
  case_code text not null unique,
  order_id uuid not null references private.orders(id) on delete restrict,
  order_code_snapshot text not null,
  customer_id uuid references private.customers(id) on delete set null,
  target_fulfillment_record_id uuid references private.order_fulfillment_records(id) on delete restrict,
  request_kind text not null,
  issue_type text not null,
  subject text,
  description text not null,
  eligibility_status text not null,
  status text not null default 'NEW',
  resolution_type text,
  resolution_note text,
  customer_last_message_at timestamptz,
  admin_last_action_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint support_cases_code_check check (case_code ~ '^BH-[0-9]{6}-[A-Z0-9]{6}$'),
  constraint support_cases_request_kind_check check (request_kind in ('SUPPORT', 'WARRANTY')),
  constraint support_cases_issue_type_check check (issue_type in (
    'LOGIN_FAILED', 'PRODUCT_STOPPED', 'WRONG_DELIVERY', 'NOT_RECEIVED',
    'NEED_GUIDANCE', 'CREDENTIAL_INVALID', 'OTHER'
  )),
  constraint support_cases_eligibility_check check (eligibility_status in (
    'ELIGIBLE', 'EXPIRED', 'NO_WARRANTY', 'MANUAL_REVIEW', 'NOT_DELIVERED', 'ORDER_INVALID'
  )),
  constraint support_cases_status_check check (status in (
    'NEW', 'IN_REVIEW', 'WAITING_PROVIDER', 'WAITING_CUSTOMER',
    'RESOLVED', 'REJECTED', 'CANCELLED'
  )),
  constraint support_cases_resolution_type_check check (
    resolution_type is null or resolution_type in (
      'GUIDANCE', 'PROVIDER_FIXED', 'REPLACEMENT_REQUIRED', 'REFUND_REQUIRED',
      'NO_FAULT_FOUND', 'OUT_OF_WARRANTY', 'CUSTOMER_CANCELLED', 'OTHER'
    )
  ),
  constraint support_cases_description_check check (char_length(description) between 10 and 3000),
  constraint support_cases_subject_check check (subject is null or char_length(subject) between 1 and 160),
  constraint support_cases_resolution_check check (
    (status = 'RESOLVED' and resolution_type is not null and nullif(btrim(resolution_note), '') is not null and resolved_at is not null)
    or (status <> 'RESOLVED')
  )
);

create unique index support_cases_one_active_issue_idx
  on private.support_cases(order_id, issue_type)
  where status in ('NEW', 'IN_REVIEW', 'WAITING_PROVIDER', 'WAITING_CUSTOMER');
create index support_cases_order_idx on private.support_cases(order_id, created_at desc);
create index support_cases_customer_idx on private.support_cases(customer_id, created_at desc)
  where customer_id is not null;
create index support_cases_status_created_idx on private.support_cases(status, created_at desc);
create index support_cases_kind_created_idx on private.support_cases(request_kind, created_at desc);
create index support_cases_eligibility_created_idx on private.support_cases(eligibility_status, created_at desc);
create index support_cases_target_fulfillment_idx on private.support_cases(target_fulfillment_record_id)
  where target_fulfillment_record_id is not null;

create table private.support_case_events (
  id bigint generated always as identity primary key,
  case_id uuid not null references private.support_cases(id) on delete restrict,
  event_type text not null,
  actor_type text not null,
  actor_id uuid,
  visibility text not null,
  message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint support_case_events_type_check check (event_type in (
    'CASE_CREATED', 'ELIGIBILITY_EVALUATED', 'ADMIN_ACCEPTED', 'STATUS_CHANGED',
    'CUSTOMER_MESSAGE', 'ADMIN_MESSAGE', 'INTERNAL_NOTE', 'PROVIDER_CONTACTED',
    'PROVIDER_RESPONSE', 'RESOLUTION_RECORDED', 'CASE_REJECTED', 'CASE_CANCELLED'
  )),
  constraint support_case_events_actor_check check (actor_type in ('CUSTOMER', 'ADMIN', 'SYSTEM')),
  constraint support_case_events_visibility_check check (visibility in ('CUSTOMER', 'INTERNAL')),
  constraint support_case_events_message_check check (message is null or char_length(message) between 1 and 3000)
);

create index support_case_events_case_created_idx
  on private.support_case_events(case_id, created_at, id);

create or replace function private.touch_and_validate_support_case()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
begin
  if new.id is distinct from old.id
     or new.case_code is distinct from old.case_code
     or new.order_id is distinct from old.order_id
     or new.order_code_snapshot is distinct from old.order_code_snapshot
     or new.customer_id is distinct from old.customer_id
     or new.target_fulfillment_record_id is distinct from old.target_fulfillment_record_id
     or new.request_kind is distinct from old.request_kind
     or new.issue_type is distinct from old.issue_type
     or new.subject is distinct from old.subject
     or new.description is distinct from old.description
     or new.eligibility_status is distinct from old.eligibility_status
     or new.created_at is distinct from old.created_at then
    raise exception 'support case identity and original request are immutable';
  end if;

  if old.status in ('RESOLVED', 'REJECTED', 'CANCELLED') then
    raise exception 'terminal support cases are immutable';
  end if;

  if new.status is distinct from old.status and not (
    (old.status = 'NEW' and new.status in ('IN_REVIEW', 'CANCELLED'))
    or (old.status = 'IN_REVIEW' and new.status in ('WAITING_PROVIDER', 'WAITING_CUSTOMER', 'RESOLVED', 'REJECTED'))
    or (old.status = 'WAITING_PROVIDER' and new.status in ('IN_REVIEW', 'WAITING_CUSTOMER', 'RESOLVED', 'REJECTED'))
    or (old.status = 'WAITING_CUSTOMER' and new.status in ('IN_REVIEW', 'WAITING_PROVIDER', 'RESOLVED', 'REJECTED'))
  ) then
    raise exception 'invalid support case status transition: % -> %', old.status, new.status;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger support_cases_validate_update
before update on private.support_cases
for each row execute function private.touch_and_validate_support_case();

create or replace function private.prevent_support_case_event_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'support_case_events is append-only';
end;
$$;

create trigger support_case_events_append_only
before update or delete on private.support_case_events
for each row execute function private.prevent_support_case_event_mutation();

revoke all on table private.support_cases from public, anon, authenticated;
revoke all on table private.support_case_events from public, anon, authenticated;
revoke all on sequence private.support_case_events_id_seq from public, anon, authenticated;

grant select, insert, update on table private.support_cases to app_runtime;
grant select, insert on table private.support_case_events to app_runtime;
grant usage, select on sequence private.support_case_events_id_seq to app_runtime;

alter table private.support_cases enable row level security;
alter table private.support_case_events enable row level security;

create policy app_runtime_all on private.support_cases
  for all to app_runtime using (true) with check (true);
create policy app_runtime_read on private.support_case_events
  for select to app_runtime using (true);
create policy app_runtime_insert on private.support_case_events
  for insert to app_runtime with check (true);

comment on table private.support_cases is
  'Support and warranty requests linked to the exact delivered fulfillment snapshot.';
comment on table private.support_case_events is
  'Append-only customer-visible and internal timeline for support cases.';

commit;
