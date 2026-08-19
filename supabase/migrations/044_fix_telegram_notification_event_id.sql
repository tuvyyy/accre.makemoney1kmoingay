begin;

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
  if target_event_type not in ('PAYMENT_SUCCESS', 'ORDER_PROCESSING', 'ORDER_DELIVERED', 'ORDER_FAILED') then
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
  from private.telegram_order_links order_link
  where order_link.order_id = target_order.id
  on conflict (dedupe_key) do nothing
  returning id into created_event_id;

  if created_event_id is null then
    return;
  end if;

  insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
  select created_event_id, order_link.telegram_user_id, order_link.chat_id
  from private.telegram_order_links order_link
  join private.telegram_users telegram_user
    on telegram_user.telegram_user_id = order_link.telegram_user_id
  where order_link.order_id = target_order.id
    and telegram_user.notifications_enabled
    and not telegram_user.is_blocked
  on conflict (event_id, chat_id) do nothing;
end;
$$;

commit;
