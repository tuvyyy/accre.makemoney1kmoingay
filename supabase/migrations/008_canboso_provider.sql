insert into providers (
  name,
  code,
  type,
  base_url,
  api_key_env_name,
  description,
  is_active
) values (
  'CanBoSo',
  'CANBOSO',
  'API',
  'https://canboso.com',
  'CANBOSO_API_KEY',
  'Nguồn hàng Buyer API CanBoSo.',
  true
)
on conflict (code) do update set
  name = excluded.name,
  type = excluded.type,
  base_url = excluded.base_url,
  api_key_env_name = excluded.api_key_env_name,
  description = excluded.description,
  is_active = excluded.is_active;
