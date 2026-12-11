-- Replace the previous SQL Editor contents with this entire file and run it.
-- One read-only statement, one result table. No account changes or secrets.
select
  c.id is not null as account_found,
  coalesce(c.phone = '0368878419', false) as matches_login_phone,
  coalesce(c.password_hash is not null and length(c.password_hash) > 0, false) as password_configured,
  c.approval_status,
  c.is_active,
  c.password_changed_at at time zone 'Asia/Ho_Chi_Minh' as password_changed_vietnam,
  (
    select max(a.created_at) at time zone 'Asia/Ho_Chi_Minh'
    from private.audit_logs a
    where a.event_type = 'CUSTOMER_LOGIN_SUCCESS'
      and a.actor_type = 'CUSTOMER' and a.actor_id = c.id
  ) as this_customer_last_success_vietnam
from (values (1)) as probe(n)
left join private.customers c
  on c.phone = '0368878419' or c.contact = '0368878419';
