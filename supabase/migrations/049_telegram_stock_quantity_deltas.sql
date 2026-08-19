begin;

alter table private.telegram_product_stock_state
  add column if not exists stock_quantity bigint;

alter table private.telegram_product_stock_state
  drop constraint if exists telegram_product_stock_state_quantity_check;
alter table private.telegram_product_stock_state
  add constraint telegram_product_stock_state_quantity_check check (
    stock_quantity is null or stock_quantity >= 0
  );

-- Establish a truthful baseline before quantity-delta notifications are enabled.
-- Existing stock must not be announced as newly imported when this migration runs.
update private.telegram_product_stock_state state
set stock_quantity = resolved.stock_quantity,
    observed_at = now()
from (
  select shop_product.id as shop_product_id,
    case
      when shop_product.fulfillment_mode = 'LOCAL_INVENTORY' then (
        select count(*)::bigint
        from private.product_inventory_items inventory
        where inventory.shop_product_id = shop_product.id
          and inventory.status = 'AVAILABLE'
      )
      when coalesce(
        provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
        provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
      ) ~ '^-?[0-9]+([.][0-9]+)?$' then greatest(floor(coalesce(
        provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
        provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available'
      )::numeric), 0)::bigint
      else null
    end as stock_quantity
  from public.shop_products shop_product
  left join private.provider_products provider_product
    on provider_product.id = shop_product.provider_product_id
) resolved
where resolved.shop_product_id = state.shop_product_id;

create or replace function private.refresh_telegram_stock_transitions(target_provider_id uuid)
returns integer
language plpgsql
set search_path = private, public, pg_temp
as $$
declare
  product record;
  previous_state text;
  previous_quantity bigint;
  next_sequence bigint;
  created_event_id uuid;
  event_count integer := 0;
  event_type text;
  added_quantity bigint;
  should_emit boolean;
begin
  for product in
    select
      shop_product.id as shop_product_id,
      case
        when coalesce(
          provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
        ) ~ '^-?[0-9]+([.][0-9]+)?$' then greatest(floor(coalesce(
          provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available'
        )::numeric), 0)::bigint
        else null
      end as stock_quantity,
      case
        when lower(coalesce(provider_product.raw_data->>'api_enabled', 'true')) = 'false' then null
        when not provider_product.is_active then 'OUT_OF_STOCK'
        when coalesce(
          provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
          provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
        ) ~ '^-?[0-9]+([.][0-9]+)?$'
          and coalesce(
            provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
            provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available'
          )::numeric <= 0 then 'OUT_OF_STOCK'
        when lower(coalesce(
          provider_product.raw_data->>'inStock', provider_product.raw_data->>'in_stock',
          provider_product.raw_data->>'available', ''
        )) = 'false' then 'OUT_OF_STOCK'
        when shop_product.is_active and (
          coalesce(
            provider_product.raw_data->>'stock', provider_product.raw_data->>'quantity',
            provider_product.raw_data->'stats'->>'available', provider_product.raw_data->>'available', ''
          ) ~ '^-?[0-9]+([.][0-9]+)?$'
          or lower(coalesce(
            provider_product.raw_data->>'inStock', provider_product.raw_data->>'in_stock',
            provider_product.raw_data->>'available', ''
          )) = 'true'
        ) then 'AVAILABLE'
        else null
      end as stock_state
    from private.provider_products provider_product
    join public.shop_products shop_product
      on shop_product.provider_product_id = provider_product.id
    where provider_product.provider_id = target_provider_id
  loop
    if product.stock_state is null then
      continue;
    end if;

    select stock_state, stock_quantity
    into previous_state, previous_quantity
    from private.telegram_product_stock_state
    where shop_product_id = product.shop_product_id
    for update;

    if not found then
      insert into private.telegram_product_stock_state (
        shop_product_id, stock_state, stock_quantity
      ) values (
        product.shop_product_id, product.stock_state, product.stock_quantity
      )
      on conflict (shop_product_id) do nothing;
      continue;
    end if;

    added_quantity := case
      when product.stock_state = 'AVAILABLE'
        and product.stock_quantity is not null
        and previous_quantity is not null
        and product.stock_quantity > previous_quantity
      then product.stock_quantity - previous_quantity
      when previous_state = 'OUT_OF_STOCK'
        and product.stock_state = 'AVAILABLE'
        and product.stock_quantity is not null
      then product.stock_quantity
      else 0
    end;
    should_emit := previous_state is distinct from product.stock_state or added_quantity > 0;

    if not should_emit then
      update private.telegram_product_stock_state
      set stock_quantity = coalesce(product.stock_quantity, stock_quantity),
          observed_at = now()
      where shop_product_id = product.shop_product_id;
      continue;
    end if;

    update private.telegram_product_stock_state
    set stock_state = product.stock_state,
        stock_quantity = coalesce(product.stock_quantity, stock_quantity),
        transition_seq = transition_seq + 1,
        observed_at = now()
    where shop_product_id = product.shop_product_id
    returning transition_seq into next_sequence;

    event_type := case product.stock_state
      when 'AVAILABLE' then 'PRODUCT_BACK_IN_STOCK'
      else 'PRODUCT_OUT_OF_STOCK'
    end;
    created_event_id := null;

    insert into private.notification_events (
      event_type, shop_product_id, dedupe_key, payload
    ) values (
      event_type,
      product.shop_product_id,
      'stock:' || product.shop_product_id || ':' || next_sequence || ':' || event_type,
      jsonb_build_object(
        'stock_state', product.stock_state,
        'previous_stock', previous_quantity,
        'current_stock', product.stock_quantity,
        'added_quantity', added_quantity
      )
    )
    on conflict (dedupe_key) do nothing
    returning id into created_event_id;

    if created_event_id is not null then
      insert into private.notification_deliveries (event_id, telegram_user_id, chat_id)
      select created_event_id, telegram_user.telegram_user_id, telegram_user.chat_id
      from private.telegram_users telegram_user
      left join private.telegram_subscriptions subscription
        on subscription.telegram_user_id = telegram_user.telegram_user_id
        and subscription.shop_product_id = product.shop_product_id
      where telegram_user.notifications_enabled
        and not telegram_user.is_blocked
        and (event_type = 'PRODUCT_BACK_IN_STOCK' or subscription.notify_restock)
      on conflict (event_id, chat_id) do nothing;
      event_count := event_count + 1;
    end if;
  end loop;

  return event_count;
end;
$$;

comment on column private.telegram_product_stock_state.stock_quantity is
  'Last trustworthy observed stock quantity. Used to calculate real positive restock deltas.';

commit;
