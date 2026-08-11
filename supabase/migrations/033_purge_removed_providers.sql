begin;

update private.orders orders
set shop_product_id = null,
    provider_product_id = null,
    provider_id = null,
    updated_at = now()
where orders.shop_product_id in (
    select shop_product.id
    from public.shop_products shop_product
    join private.provider_products provider_product
      on provider_product.id = shop_product.provider_product_id
    join private.providers provider
      on provider.id = provider_product.provider_id
    where provider.code in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO')
  )
   or orders.provider_product_id in (
    select provider_product.id
    from private.provider_products provider_product
    join private.providers provider
      on provider.id = provider_product.provider_id
    where provider.code in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO')
  )
   or orders.provider_id in (
    select provider.id
    from private.providers provider
    where provider.code in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO')
  );

delete from private.fulfillment_jobs
where provider_code in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO');

delete from public.shop_products shop_product
using private.provider_products provider_product, private.providers provider
where shop_product.provider_product_id = provider_product.id
  and provider_product.provider_id = provider.id
  and provider.code in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO');

delete from private.provider_products provider_product
using private.providers provider
where provider_product.provider_id = provider.id
  and provider.code in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO');

delete from private.providers
where code in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO');

insert into private.settings (key, value, description)
values ('catalog_revision', to_jsonb(gen_random_uuid()::text), 'Public catalog change revision')
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

commit;
