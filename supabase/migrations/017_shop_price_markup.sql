begin;

insert into private.settings (key, value, description)
values ('shop_price_markup_vnd', '20000'::jsonb, 'Fixed VND markup added to provider cost')
on conflict (key) do update
set value = excluded.value, description = excluded.description, updated_at = now();

update public.shop_products shop
set sell_price = provider_product.cost_price + 20000,
    updated_at = now()
from private.provider_products provider_product
where shop.provider_product_id = provider_product.id
  and shop.sell_price is distinct from provider_product.cost_price + 20000;

commit;
