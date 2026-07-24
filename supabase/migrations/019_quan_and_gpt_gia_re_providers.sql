begin;

insert into private.providers (
  name, code, type, base_url, api_key_env_name, description, is_active
) values
  (
    'Kho Quân', 'QUAN_CANBOSO', 'API', 'https://canboso.com',
    'QUAN_CANBOSO_API_KEY', 'Buyer API riêng của kho Quân trên nền tảng CanBoSo.', true
  ),
  (
    'GPT Giá Rẻ', 'GPT_GIA_RE', 'API',
    'https://telegram-shop-bot.giaixomdong.workers.dev/api/public/v1',
    'GPT_GIA_RE_API_KEY', 'Public Buyer API của kho GPT Giá Rẻ.', true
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
