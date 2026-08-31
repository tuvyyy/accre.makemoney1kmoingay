begin;

-- Admin global search uses contains matching for human-entered names and codes.
-- Trigram indexes keep those lookups interactive as operational history grows.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create index if not exists orders_admin_search_code_trgm_idx
  on private.orders using gin (order_code extensions.gin_trgm_ops);
create index if not exists orders_admin_search_customer_name_trgm_idx
  on private.orders using gin (customer_name extensions.gin_trgm_ops);
create index if not exists orders_admin_search_customer_contact_trgm_idx
  on private.orders using gin (customer_contact extensions.gin_trgm_ops);
create index if not exists orders_admin_search_product_name_trgm_idx
  on private.orders using gin (product_name extensions.gin_trgm_ops);

create index if not exists customers_admin_search_name_trgm_idx
  on private.customers using gin (name extensions.gin_trgm_ops);
create index if not exists customers_admin_search_email_trgm_idx
  on private.customers using gin (email extensions.gin_trgm_ops);
create index if not exists customers_admin_search_contact_trgm_idx
  on private.customers using gin (contact extensions.gin_trgm_ops);

create index if not exists shop_products_admin_search_name_trgm_idx
  on public.shop_products using gin (name extensions.gin_trgm_ops);
create index if not exists shop_products_admin_search_slug_trgm_idx
  on public.shop_products using gin (slug extensions.gin_trgm_ops);
create index if not exists provider_products_admin_search_name_trgm_idx
  on private.provider_products using gin (name extensions.gin_trgm_ops);
create index if not exists provider_products_admin_search_external_id_trgm_idx
  on private.provider_products using gin (external_product_id extensions.gin_trgm_ops);

create index if not exists payment_events_admin_search_transaction_trgm_idx
  on private.payment_events using gin (transaction_id extensions.gin_trgm_ops);
create index if not exists fulfillment_jobs_admin_search_provider_order_trgm_idx
  on private.fulfillment_jobs using gin (provider_order_id extensions.gin_trgm_ops);
create index if not exists fulfillment_records_admin_search_provider_order_trgm_idx
  on private.order_fulfillment_records using gin (provider_order_id extensions.gin_trgm_ops);

commit;
