insert into settings (key, value, description) values
  ('payment_bank_name', to_jsonb('MBBank'::text), 'Tên ngân hàng nhận chuyển khoản.'),
  ('payment_bank_code', to_jsonb('MB'::text), 'Mã ngân hàng dùng cho VietQR.'),
  (
    'payment_account_number',
    to_jsonb('0123456789'::text),
    'Số tài khoản nhận chuyển khoản.'
  ),
  (
    'payment_account_name',
    to_jsonb('NGUYEN VAN A'::text),
    'Tên chủ tài khoản nhận chuyển khoản.'
  ),
  (
    'payment_qr_note',
    to_jsonb('Vui lòng chuyển khoản đúng nội dung mã đơn'::text),
    'Ghi chú hiển thị ở box thanh toán.'
  )
on conflict (key) do update set
  value = excluded.value,
  description = excluded.description;
