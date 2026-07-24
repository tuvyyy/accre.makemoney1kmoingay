begin;

update private.provider_products provider_product
set cost_price = 0,
    updated_at = now()
from private.providers provider
where provider.id = provider_product.provider_id
  and provider.code = 'OWN_STORE'
  and provider_product.cost_price <> 0;

update private.orders orders
set cost_price = 0,
    updated_at = now()
from private.provider_products provider_product
join private.providers provider on provider.id = provider_product.provider_id
where orders.provider_product_id = provider_product.id
  and provider.code = 'OWN_STORE'
  and orders.cost_price <> 0;

create or replace function private.enforce_own_store_zero_cost()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
begin
  if exists (
    select 1
    from private.providers provider
    where provider.id = new.provider_id
      and provider.code = 'OWN_STORE'
  ) then
    new.cost_price := 0;
  end if;

  return new;
end;
$$;

drop trigger if exists provider_products_own_store_zero_cost
on private.provider_products;

create trigger provider_products_own_store_zero_cost
before insert or update of provider_id, cost_price
on private.provider_products
for each row
execute function private.enforce_own_store_zero_cost();

commit;
