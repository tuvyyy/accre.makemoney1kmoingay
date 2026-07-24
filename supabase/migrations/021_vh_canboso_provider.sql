begin;

insert into private.providers (
  name, code, type, base_url, api_key_env_name, description, is_active
) values (
  'Kho VH', 'VH_CANBOSO', 'API', 'https://canboso.com',
  'VH_CANBOSO_API_KEY', 'Buyer API riêng của kho VH trên nền tảng CanBoSo.', true
)
on conflict (code) do update set
  name = excluded.name,
  type = excluded.type,
  base_url = excluded.base_url,
  api_key_env_name = excluded.api_key_env_name,
  description = excluded.description,
  is_active = excluded.is_active,
  updated_at = now();

commit;
