begin;

create index if not exists audit_logs_created_idx
  on private.audit_logs(created_at desc, id desc);
create index if not exists audit_logs_event_created_idx
  on private.audit_logs(event_type, created_at desc);
create index if not exists audit_logs_actor_created_idx
  on private.audit_logs(actor_type, created_at desc);
create index if not exists audit_logs_order_created_idx
  on private.audit_logs(order_id, created_at desc)
  where order_id is not null;

commit;
