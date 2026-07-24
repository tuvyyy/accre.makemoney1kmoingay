begin;

insert into private.providers (name, code, type, base_url, api_key_env_name, description, is_active)
values ('Kho của tôi', 'OWN_STORE', 'MANUAL', null, null, 'Sản phẩm do shop tự quản lý thủ công.', true)
on conflict (code) do update
set name = excluded.name,
    type = excluded.type,
    description = excluded.description,
    is_active = true,
    updated_at = now();

commit;
