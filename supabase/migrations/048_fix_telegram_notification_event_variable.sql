begin;

-- Migration 047 used `event_id` for both a PL/pgSQL variable and a column in
-- the notification delivery conflict target. PostgreSQL correctly rejected
-- terminal order updates as ambiguous. Keep the same notification semantics
-- while giving the local variable an unambiguous name.
create or replace function private.enqueue_telegram_order_notification(
  target_order private.orders,
  target_event_type text
)
returns void
language plpgsql
set search_path = private, public, pg_temp
as $$
declare
  created_event_id uuid;
begin
  if target_event_type not in ('ORDER_DELIVERED', 'ORDER_FAILED') then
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
  returning id into created_event_id;

  if created_event_id is null then
    return;
  end if;

  insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
  select created_event_id, link.telegram_user_id, link.chat_id
  from private.telegram_order_links link
  join private.telegram_users telegram_user
    on telegram_user.telegram_user_id = link.telegram_user_id
  where link.order_id = target_order.id
    and not telegram_user.is_blocked
  on conflict (event_id, chat_id) do nothing;
end;
$$;

commit;
