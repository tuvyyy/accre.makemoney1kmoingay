begin;

update public.shop_products shop_product
set is_active = false,
    updated_at = now()
from private.provider_products provider_product
join private.providers provider on provider.id = provider_product.provider_id
where shop_product.provider_product_id = provider_product.id
  and provider.code in ('QUAN_CANBOSO', 'VH_CANBOSO')
  and shop_product.is_active = true;

update private.provider_products provider_product
set is_active = false,
    updated_at = now()
from private.providers provider
where provider.id = provider_product.provider_id
  and provider.code in ('QUAN_CANBOSO', 'VH_CANBOSO')
  and provider_product.is_active = true;

update private.providers
set is_active = false,
    description = 'Nguồn đã ngừng sử dụng và được giữ lại chỉ để bảo toàn lịch sử đơn hàng.',
    updated_at = now()
where code in ('QUAN_CANBOSO', 'VH_CANBOSO');

insert into private.settings (key, value, description)
values ('catalog_revision', to_jsonb(gen_random_uuid()::text), 'Public catalog change revision')
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

commit;
