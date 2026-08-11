begin;

create index if not exists shop_products_admin_status_updated_idx
  on public.shop_products (is_active, updated_at desc, id);

create index if not exists provider_products_admin_provider_updated_idx
  on private.provider_products (provider_id, updated_at desc, id);

commit;
