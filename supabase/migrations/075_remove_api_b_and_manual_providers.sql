begin;

-- Deactivate shop products linked to API_B and MANUAL
update public.shop_products shop_product
set is_active = false,
    updated_at = now()
from private.provider_products provider_product
join private.providers provider on provider.id = provider_product.provider_id
where shop_product.provider_product_id = provider_product.id
  and upper(provider.code) in ('API_B', 'MANUAL')
  and shop_product.is_active = true;

-- Deactivate provider products
update private.provider_products provider_product
set is_active = false,
    updated_at = now()
from private.providers provider
where provider.id = provider_product.provider_id
  and upper(provider.code) in ('API_B', 'MANUAL')
  and provider_product.is_active = true;

-- Archive / Deactivate providers
update private.providers
set is_active = false,
    archived_at = coalesce(archived_at, now()),
    description = 'Nguồn đã ngừng sử dụng theo yêu cầu admin.',
    updated_at = now()
where upper(code) in ('API_B', 'MANUAL');

-- Update catalog revision
insert into private.settings (key, value, description)
values ('catalog_revision', to_jsonb(gen_random_uuid()::text), 'Public catalog change revision')
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

commit;
