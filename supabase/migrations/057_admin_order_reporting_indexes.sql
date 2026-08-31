begin;

-- Keeps admin pagination stable without sorting the full orders table.
create index if not exists orders_admin_created_id_idx
  on private.orders (created_at desc, id desc);

-- Supports the provider/date filters used by Orders and Revenue.
create index if not exists orders_admin_provider_created_idx
  on private.orders (provider_id, created_at desc, id desc);

-- Covers the rows that are eligible for production revenue reports.
create index if not exists orders_admin_revenue_created_idx
  on private.orders (created_at desc, provider_id, payment_provider)
  include (sell_price, cost_price, paid_at)
  where status = 'DA_GIAO_HANG' and payment_status is distinct from 'REFUNDED';

-- Makes the default "Cần xử lý" queue cheap as order volume grows.
create index if not exists orders_admin_attention_created_idx
  on private.orders (created_at desc, id desc)
  where payment_review_required = true
    or status in ('DA_THANH_TOAN', 'DANG_XU_LY', 'DANG_GOI_API', 'LOI_API', 'CHO_XU_LY_THU_CONG');

commit;
