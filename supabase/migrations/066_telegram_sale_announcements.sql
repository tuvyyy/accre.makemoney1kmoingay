begin;

alter table private.notification_events
  drop constraint notification_events_event_type_check;
alter table private.notification_events
  add constraint notification_events_event_type_check check (event_type in (
    'PAYMENT_SUCCESS', 'ORDER_PROCESSING', 'ORDER_DELIVERED', 'ORDER_FAILED', 'ORDER_REPLACED',
    'PRODUCT_OUT_OF_STOCK', 'PRODUCT_BACK_IN_STOCK', 'ADMIN_BROADCAST', 'SALE_CONFIRMED'
  ));

create or replace function private.capture_telegram_confirmed_sale()
returns trigger
language plpgsql
set search_path = private, public, pg_temp
as $$
declare
  created_event_id uuid;
begin
  -- Announce a newly accepted payment, including one just cleared from review.
  -- Ordinary delivery/status edits must never announce historical purchases.
  if tg_op = 'UPDATE' then
    if old.payment_status = 'PAID' and not coalesce(old.payment_review_required, false) then
      return new;
    end if;
  end if;
  if new.payment_status is distinct from 'PAID'
    or coalesce(new.payment_review_required, false)
    or new.status not in ('DA_THANH_TOAN', 'DANG_XU_LY', 'DANG_GOI_API', 'CHO_XU_LY_THU_CONG', 'DA_GIAO_HANG')
    or new.paid_at is null or new.paid_at < now() - interval '30 minutes' then
    return new;
  end if;

  insert into private.notification_events (
    event_type, shop_product_id, order_code, dedupe_key, payload
  )
  select 'SALE_CONFIRMED', product.id, new.order_code,
    'sale:' || new.order_code || ':SALE_CONFIRMED',
    jsonb_build_object('quantity', 1)
  from public.shop_products product
  where product.id = new.shop_product_id
    and product.is_active
    and coalesce((to_jsonb(product)->>'show_on_telegram')::boolean, false)
  on conflict (dedupe_key) do nothing
  returning id into created_event_id;

  if created_event_id is null then return new; end if;

  insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
  select created_event_id, recipient.telegram_user_id, recipient.chat_id
  from private.telegram_users recipient
  where recipient.notifications_enabled and not recipient.is_blocked
    and not exists (
      select 1 from private.telegram_order_links buyer
      where buyer.order_id = new.id
        and (buyer.telegram_user_id = recipient.telegram_user_id or buyer.chat_id = recipient.chat_id)
    )
  on conflict (event_id, chat_id) do nothing;
  return new;
end;
$$;

create trigger orders_capture_telegram_confirmed_sale
after insert or update of payment_status, payment_review_required on private.orders
for each row execute function private.capture_telegram_confirmed_sale();

revoke all on function private.capture_telegram_confirmed_sale() from public, anon, authenticated;
grant execute on function private.capture_telegram_confirmed_sale() to app_runtime;

-- No backfill: only payments accepted after this migration create announcements.
commit;
