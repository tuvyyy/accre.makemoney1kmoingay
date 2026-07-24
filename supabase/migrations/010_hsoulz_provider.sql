insert into providers (
  name,
  code,
  type,
  base_url,
  api_key_env_name,
  description,
  is_active
) values (
  'Hsoulz AIShopbot',
  'HSOULZ',
  'API',
  '',
  'HSOULZ_API_KEY',
  'Nguồn hàng Hsoulz AIShopbot Buyer API.',
  true
)
on conflict (code) do update set
  name = excluded.name,
  type = excluded.type,
  api_key_env_name = excluded.api_key_env_name,
  description = excluded.description,
  is_active = excluded.is_active;
