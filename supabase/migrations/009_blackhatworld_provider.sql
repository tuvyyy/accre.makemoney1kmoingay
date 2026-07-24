insert into providers (
  name,
  code,
  type,
  base_url,
  api_key_env_name,
  description,
  is_active
) values (
  'BlackHatWorld',
  'BLACKHATWORLD',
  'API',
  'http://ec2-54-255-237-146.ap-southeast-1.compute.amazonaws.com:3002',
  'BUYER_API_KEY',
  'Nguồn hàng Developer Buyer API BlackHatWorld.',
  true
)
on conflict (code) do update set
  name = excluded.name,
  type = excluded.type,
  base_url = excluded.base_url,
  api_key_env_name = excluded.api_key_env_name,
  description = excluded.description,
  is_active = excluded.is_active;
