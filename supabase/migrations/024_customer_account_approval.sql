begin;

alter table private.customers
  add column if not exists approval_status text not null default 'PENDING',
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references private.admin_users(id) on delete set null,
  add column if not exists rejected_at timestamptz;

update private.customers
set approval_status = 'APPROVED',
    approved_at = coalesce(approved_at, created_at, now()),
    rejected_at = null
where password_hash is not null
  and is_active = true
  and approval_status = 'PENDING';

alter table private.customers
  drop constraint if exists customers_approval_status_check;

alter table private.customers
  add constraint customers_approval_status_check
  check (approval_status in ('PENDING', 'APPROVED', 'REJECTED'));

create index if not exists customers_approval_queue_idx
on private.customers(approval_status, created_at desc);

commit;
