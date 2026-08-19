begin;

-- Payment/processing remain available in the audit/activity system. Telegram only
-- queues customer-facing terminal notifications to avoid duplicate chat bubbles.
create or replace function private.enqueue_telegram_order_notification(
  target_order private.orders,
  target_event_type text
)
returns void
language plpgsql
set search_path = private, public, pg_temp
as $$
declare
  event_id uuid;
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
  returning id into event_id;

  if event_id is null then
    return;
  end if;

  -- Delivery/failure is transactional communication, not an optional marketing
  -- alert, so it must still reach an owner who disabled product notifications.
  insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
  select event_id, link.telegram_user_id, link.chat_id
  from private.telegram_order_links link
  join private.telegram_users telegram_user
    on telegram_user.telegram_user_id = link.telegram_user_id
  where link.order_id = target_order.id
    and not telegram_user.is_blocked
  on conflict (event_id, chat_id) do nothing;
end;
$$;

commit;
