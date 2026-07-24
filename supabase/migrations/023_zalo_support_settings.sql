begin;

insert into private.settings (key, value, description)
values
  (
    'support_zalo_name',
    to_jsonb('Nguyễn Ngọc Tú Vy'::text),
    'Tên tài khoản Zalo hỗ trợ khách hàng.'
  ),
  (
    'support_zalo_phone',
    to_jsonb(''::text),
    'Số điện thoại Zalo công khai. Để trống nếu chỉ hỗ trợ bằng QR.'
  ),
  (
    'support_zalo_url',
    to_jsonb(''::text),
    'Liên kết zalo.me chính xác của tài khoản hỗ trợ.'
  ),
  (
    'support_zalo_qr_image',
    to_jsonb(''::text),
    'Đường dẫn ảnh QR Zalo gốc trong public, ví dụ /support/zalo-qr.jpg.'
  )
on conflict (key) do nothing;

commit;
