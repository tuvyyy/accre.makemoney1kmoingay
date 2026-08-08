begin;

insert into private.providers (
  name,
  code,
  type,
  base_url,
  api_key_env_name,
  description,
  is_active
)
values (
  'LeHaiPremium',
  'LEHAI_PREMIUM',
  'API',
  'https://api.lehaipremium.me',
  'LEHAI_PREMIUM_API_KEY',
  'Official LeHai Premium Buyer API.',
  true
)
on conflict (code) do update
set name = excluded.name,
    type = excluded.type,
    base_url = excluded.base_url,
    api_key_env_name = excluded.api_key_env_name,
    description = excluded.description,
    is_active = excluded.is_active,
    updated_at = now();

insert into private.settings (key, value, description)
values (
  'catalog_revision',
  to_jsonb(gen_random_uuid()::text),
  'Public catalog change revision'
)
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

commit;
