begin;

alter table private.notification_events
  drop constraint notification_events_event_type_check;
alter table private.notification_events
  add constraint notification_events_event_type_check check (event_type in (
    'PAYMENT_SUCCESS', 'ORDER_PROCESSING', 'ORDER_DELIVERED', 'ORDER_FAILED', 'ORDER_REPLACED',
    'PRODUCT_OUT_OF_STOCK', 'PRODUCT_BACK_IN_STOCK', 'ADMIN_BROADCAST', 'SALE_CONFIRMED', 'ORDER_EXPIRED'
  ));

commit;
