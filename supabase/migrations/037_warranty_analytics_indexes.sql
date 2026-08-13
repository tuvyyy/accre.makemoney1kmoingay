begin;

-- Phase 3 analytics stays on immutable snapshots. These composite indexes match the
-- date-range and attribution predicates used by the admin aggregate queries.
create index if not exists order_fulfillment_records_provider_code_delivered_idx
  on private.order_fulfillment_records(provider_code_snapshot, delivered_at desc);

create index if not exists order_fulfillment_records_shop_product_delivered_idx
  on private.order_fulfillment_records(shop_product_id_snapshot, delivered_at desc)
  where shop_product_id_snapshot is not null;

create index if not exists support_case_events_case_type_created_idx
  on private.support_case_events(case_id, event_type, created_at, id);

create index if not exists support_cases_created_idx
  on private.support_cases(created_at desc);

create index if not exists support_cases_resolved_idx
  on private.support_cases(resolved_at desc)
  where resolved_at is not null;

commit;
