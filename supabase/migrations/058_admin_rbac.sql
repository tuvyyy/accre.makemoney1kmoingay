begin;

-- Legacy ADMIN accounts become owners so existing deployments keep full access.
update private.admin_users
set role = 'OWNER', updated_at = now()
where role = 'ADMIN' or role not in ('OWNER', 'OPS', 'FINANCE', 'SUPPORT', 'MARKETING', 'VIEWER');

alter table private.admin_users
  alter column role set default 'VIEWER';

alter table private.admin_users
  drop constraint if exists admin_users_role_check;
alter table private.admin_users
  add constraint admin_users_role_check
  check (role in ('OWNER', 'OPS', 'FINANCE', 'SUPPORT', 'MARKETING', 'VIEWER'));

create index if not exists admin_users_role_active_idx
  on private.admin_users (role, is_active, created_at desc);

comment on column private.admin_users.role is
  'Application-enforced admin role: OWNER, OPS, FINANCE, SUPPORT, MARKETING, or VIEWER.';

commit;
