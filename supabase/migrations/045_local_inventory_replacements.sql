begin;

alter table private.support_case_replacements
  add column if not exists replacement_source_type text not null default 'API_PROVIDER',
  add column if not exists inventory_item_id uuid references private.product_inventory_items(id) on delete restrict,
  add column if not exists fulfillment_record_id uuid references private.order_fulfillment_records(id) on delete restrict,
  add column if not exists selection_strategy text,
  add column if not exists reason text;

alter table private.support_case_replacements
  drop constraint if exists support_case_replacements_source_type_check;
alter table private.support_case_replacements
  add constraint support_case_replacements_source_type_check check (
    replacement_source_type in ('API_PROVIDER', 'LOCAL_INVENTORY')
  );

alter table private.support_case_replacements
  drop constraint if exists support_case_replacements_inventory_source_check;
alter table private.support_case_replacements
  add constraint support_case_replacements_inventory_source_check check (
    (replacement_source_type = 'API_PROVIDER'
      and inventory_item_id is null and selection_strategy is null)
    or
    (replacement_source_type = 'LOCAL_INVENTORY'
      and inventory_item_id is not null
      and selection_strategy in ('AUTO', 'SPECIFIC'))
  );

alter table private.support_case_replacements
  drop constraint if exists support_case_replacements_reason_length_check;
alter table private.support_case_replacements
  add constraint support_case_replacements_reason_length_check check (
    reason is null or char_length(reason) between 1 and 240
  );

create unique index if not exists support_case_replacements_inventory_item_unique_idx
  on private.support_case_replacements(inventory_item_id)
  where inventory_item_id is not null;
create unique index if not exists support_case_replacements_fulfillment_record_unique_idx
  on private.support_case_replacements(fulfillment_record_id)
  where fulfillment_record_id is not null;

alter table private.product_inventory_items
  add column if not exists reserved_replacement_id uuid references private.support_case_replacements(id) on delete restrict,
  add column if not exists delivered_replacement_id uuid references private.support_case_replacements(id) on delete restrict;

alter table private.product_inventory_items
  drop constraint if exists product_inventory_items_state_check;
alter table private.product_inventory_items
  add constraint product_inventory_items_state_check check (
    (status in ('AVAILABLE', 'DISABLED')
      and reserved_order_id is null and reserved_at is null
      and delivered_order_id is null and delivered_at is null
      and reserved_replacement_id is null and delivered_replacement_id is null)
    or
    (status = 'RESERVED' and reserved_at is not null and delivered_at is null
      and (
        (reserved_order_id is not null and delivered_order_id is null
          and reserved_replacement_id is null and delivered_replacement_id is null)
        or
        (reserved_order_id is null and delivered_order_id is null
          and reserved_replacement_id is not null and delivered_replacement_id is null)
      ))
    or
    (status = 'DELIVERED' and reserved_at is not null and delivered_at is not null
      and (
        (reserved_order_id is not null and delivered_order_id = reserved_order_id
          and reserved_replacement_id is null and delivered_replacement_id is null)
        or
        (reserved_order_id is null and delivered_order_id is null
          and reserved_replacement_id is not null
          and delivered_replacement_id = reserved_replacement_id)
      ))
  );

create unique index if not exists product_inventory_items_reserved_replacement_unique_idx
  on private.product_inventory_items(reserved_replacement_id)
  where reserved_replacement_id is not null;
create unique index if not exists product_inventory_items_delivered_replacement_unique_idx
  on private.product_inventory_items(delivered_replacement_id)
  where delivered_replacement_id is not null;

alter table private.support_case_events
  drop constraint if exists support_case_events_type_check;
alter table private.support_case_events
  add constraint support_case_events_type_check check (event_type in (
    'CASE_CREATED', 'ELIGIBILITY_EVALUATED', 'ADMIN_ACCEPTED', 'STATUS_CHANGED',
    'CUSTOMER_MESSAGE', 'ADMIN_MESSAGE', 'INTERNAL_NOTE', 'PROVIDER_CONTACTED',
    'PROVIDER_RESPONSE', 'RESOLUTION_RECORDED', 'CASE_REJECTED', 'CASE_CANCELLED',
    'REPLACEMENT_REQUESTED', 'REPLACEMENT_STARTED', 'REPLACEMENT_SUCCEEDED',
    'REPLACEMENT_FAILED_SAFE', 'REPLACEMENT_UNKNOWN',
    'LOCAL_INVENTORY_REPLACEMENT_REQUESTED', 'LOCAL_INVENTORY_REPLACEMENT_RESERVED',
    'LOCAL_INVENTORY_REPLACEMENT_SUCCEEDED', 'LOCAL_INVENTORY_REPLACEMENT_FAILED',
    'LOCAL_INVENTORY_REPLACEMENT_OUT_OF_STOCK'
  ));

alter table private.notification_events
  drop constraint if exists notification_events_event_type_check;
alter table private.notification_events
  add constraint notification_events_event_type_check check (event_type in (
    'PAYMENT_SUCCESS', 'ORDER_PROCESSING', 'ORDER_DELIVERED', 'ORDER_FAILED', 'ORDER_REPLACED',
    'PRODUCT_OUT_OF_STOCK', 'PRODUCT_BACK_IN_STOCK', 'ADMIN_BROADCAST'
  ));

comment on column private.support_case_replacements.inventory_item_id is
  'The immutable local inventory item consumed by this replacement. Never contains credentials.';
comment on column private.product_inventory_items.reserved_replacement_id is
  'Replacement ownership is separate from original order ownership to prevent item reuse.';

commit;
