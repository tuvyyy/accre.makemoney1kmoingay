begin;

alter table public.shop_products
  add column if not exists checkout_input_mode text not null default 'NONE';

alter table public.shop_products
  drop constraint if exists shop_products_checkout_input_mode_check;
alter table public.shop_products
  add constraint shop_products_checkout_input_mode_check check (
    checkout_input_mode in ('NONE', 'EMAIL')
  );

-- Gemini upgrades need a destination account. Other existing products keep the
-- fast checkout default and can be changed individually from the admin editor.
update public.shop_products
set checkout_input_mode = 'EMAIL',
    updated_at = now()
where lower(name) like '%gemini%'
  and checkout_input_mode = 'NONE';

comment on column public.shop_products.checkout_input_mode is
  'Customer information required before order creation: NONE or EMAIL.';

commit;
