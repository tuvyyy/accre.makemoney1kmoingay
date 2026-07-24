begin;

update public.shop_products shop_product
set sell_price = provider_product.cost_price + 20000,
    compare_at_price = case
      when shop_product.compare_at_price > provider_product.cost_price + 20000
        then shop_product.compare_at_price
      else null
    end,
    updated_at = now()
from private.provider_products provider_product
join private.providers provider on provider.id = provider_product.provider_id
where shop_product.provider_product_id = provider_product.id
  and provider.code = 'CANBOSO'
  and shop_product.sell_price is distinct from provider_product.cost_price + 20000;

insert into private.settings (key, value, description)
values ('catalog_revision', to_jsonb(gen_random_uuid()::text), 'Public catalog change revision')
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

commit;
