insert into providers (
  name,
  code,
  type,
  base_url,
  api_key_env_name,
  description,
  is_active
) values (
  'HatDeShop',
  'HATDE',
  'API',
  'https://hatdeshop.store/openapi/v1',
  'HATDE_API_KEY',
  'Nguồn hàng Kho riêng HatDeShop Open API.',
  true
)
on conflict (code) do update set
  name = excluded.name,
  type = excluded.type,
  base_url = excluded.base_url,
  api_key_env_name = excluded.api_key_env_name,
  description = excluded.description,
  is_active = excluded.is_active;
