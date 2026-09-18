begin;

update private.providers
set name = 'Bảo Thắng',
    description = 'Shop Bảo Thắng dùng Buyer API v2 trên nền tảng CanBoSo.',
    updated_at = now()
where code = 'CANBOSO';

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
