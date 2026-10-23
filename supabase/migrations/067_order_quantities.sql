begin;
alter table private.orders add column quantity integer not null default 1 check (quantity between 1 and 10);
alter table private.telegram_checkouts
  add column quantity integer not null default 1 check (quantity between 1 and 10),
  add column quantity_confirmed boolean not null default true;
-- Existing confirmation buttons represent one item; new purchases choose first.
alter table private.telegram_checkouts alter column quantity_confirmed set default false;

drop index private.product_inventory_items_one_item_per_order_idx;
drop index private.product_inventory_items_delivered_once_idx;

create function private.enforce_order_inventory_quantity()
returns trigger language plpgsql set search_path = private, public, pg_temp as $$
declare allowed_quantity integer;
begin
  if new.reserved_order_id is not null then
    select quantity into allowed_quantity from private.orders where id = new.reserved_order_id for update;
    if (select count(*) from private.product_inventory_items
        where reserved_order_id = new.reserved_order_id and id <> new.id) >= allowed_quantity then
      raise exception 'ORDER_INVENTORY_QUANTITY_EXCEEDED';
    end if;
  end if;
  return new;
end;
$$;
create trigger inventory_order_quantity
before insert or update of reserved_order_id, status on private.product_inventory_items
for each row execute function private.enforce_order_inventory_quantity();
revoke all on function private.enforce_order_inventory_quantity() from public, anon, authenticated;
grant execute on function private.enforce_order_inventory_quantity() to app_runtime;

-- Keep the safe outbox payload accurate as well as its live Telegram rendering.
do $$
declare definition text;
begin
  select pg_get_functiondef('private.capture_telegram_confirmed_sale()'::regprocedure) into definition;
  definition := replace(definition, 'jsonb_build_object(''quantity'', 1)', 'jsonb_build_object(''quantity'', new.quantity)');
  execute definition;
end;
$$;
commit;
