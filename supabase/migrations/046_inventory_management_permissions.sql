begin;

-- Hard deletion is performed only by the server-side inventory service after
-- locking the row and proving that it has no order, replacement or fulfillment history.
grant delete on private.product_inventory_items to app_runtime;

comment on table private.product_inventory_items is
  'Encrypted digital inventory. AVAILABLE/DISABLED rows may be corrected or removed by guarded server transactions; consumed rows are immutable history.';

commit;
