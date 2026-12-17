begin;

alter table public.shop_products add column if not exists warranty_terms jsonb;
alter table private.provider_products add column if not exists source_warranty_policy text;
alter table private.orders add column if not exists warranty_terms_snapshot jsonb;

-- Same fixed durations as lib/warranty.ts and the original 30-day month.
create or replace function private.warranty_minutes(term text)
returns integer language sql immutable strict set search_path = '' as $fn$
  select case when minutes between 1 and 5256000 then minutes::integer end
  from (
    select m[1]::bigint * case m[2]
      when 'h' then 60 when ' ngày' then 1440
      when ' tháng' then 43200 when ' năm' then 525600 end as minutes
    from regexp_match(term, '^([1-9][0-9]{0,4})(h| ngày| tháng| năm)$') as m
  ) parsed;
$fn$;
revoke all on function private.warranty_minutes(text) from public, anon, authenticated;
grant execute on function private.warranty_minutes(text) to app_runtime;

create or replace function private.apply_order_delivery_window()
returns trigger
language plpgsql
set search_path = private, pg_temp
as $$
declare
  is_first_delivery boolean := false;
begin
  if tg_op = 'UPDATE' and new.warranty_terms_snapshot is distinct from old.warranty_terms_snapshot then
    raise exception 'warranty terms are fixed at purchase';
  end if;
  if tg_op = 'UPDATE' and old.delivered_at is not null and (
    new.delivered_at is distinct from old.delivered_at
    or new.warranty_started_at is distinct from old.warranty_started_at
    or new.warranty_expires_at is distinct from old.warranty_expires_at
    or new.warranty_policy_snapshot is distinct from old.warranty_policy_snapshot
    or new.provider_id is distinct from old.provider_id
    or new.provider_product_id is distinct from old.provider_product_id
    or new.shop_product_id is distinct from old.shop_product_id
    or new.external_product_id is distinct from old.external_product_id
  ) then
    raise exception 'order delivery, warranty, and source snapshots are immutable after delivery';
  end if;

  if new.status = 'DA_GIAO_HANG' then
    if tg_op = 'INSERT' then
      is_first_delivery := true;
    elsif old.delivered_at is null and old.status is distinct from 'DA_GIAO_HANG' then
      is_first_delivery := true;
    end if;
  end if;

  if is_first_delivery then
    new.delivered_at := coalesce(new.delivered_at, now());
    new.warranty_started_at := new.delivered_at;
    new.warranty_expires_at := case
      when new.warranty_policy_snapshot = 'Không bảo hành' then new.delivered_at
      when new.warranty_policy_snapshot = 'Bảo hành full' then
        new.delivered_at + private.warranty_minutes(new.warranty_terms_snapshot->>'usage') * interval '1 minute'
      when new.warranty_policy_snapshot like 'Bảo hành %' then
        new.delivered_at + private.warranty_minutes(substr(new.warranty_policy_snapshot, 10)) * interval '1 minute'
      else null
    end;
  end if;
  return new;
end;
$$;

commit;
