begin;

delete from public.shop_products shop_product
using private.provider_products provider_product, private.providers provider
where shop_product.provider_product_id = provider_product.id
  and provider_product.provider_id = provider.id
  and provider.code = 'NOVA';

delete from private.fulfillment_jobs
where provider_code = 'NOVA';

update private.orders orders
set provider_product_id = null,
    provider_id = null,
    updated_at = now()
where orders.provider_product_id in (
    select provider_product.id
    from private.provider_products provider_product
    join private.providers provider on provider.id = provider_product.provider_id
    where provider.code = 'NOVA'
  )
   or orders.provider_id in (
    select provider.id
    from private.providers provider
    where provider.code = 'NOVA'
  );

delete from private.provider_products provider_product
using private.providers provider
where provider_product.provider_id = provider.id
  and provider.code = 'NOVA';

delete from private.providers
where code = 'NOVA';

insert into private.providers (
  name,
  code,
  type,
  base_url,
  api_key_env_name,
  description,
  is_active
)
values (
  'Hit Meow',
  'HIT_MEOW',
  'API',
  'https://canboso.com',
  'HIT_MEOW_API_KEY',
  'Buyer API v2 của kho Hit Meow.',
  true
)
on conflict (code) do update
set name = excluded.name,
    type = excluded.type,
    base_url = excluded.base_url,
    api_key_env_name = excluded.api_key_env_name,
    description = excluded.description,
    is_active = excluded.is_active,
    updated_at = now();

insert into private.settings (key, value, description)
values (
  'catalog_revision',
  to_jsonb(gen_random_uuid()::text),
  'Public catalog change revision'
)
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

commit;
