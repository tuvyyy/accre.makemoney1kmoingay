# Sunnycapcut

Nguồn riêng `SUNNYCAPCUT`, dùng Buyer API v2 tại <https://canboso.com/api/swagger/>.
Khóa server-only: `SUNNYCAPCUT_API_KEY`. Base URL: `https://canboso.com`.

Khi khóa đã được cấu hình, trang admin đăng ký metadata nguồn nếu chưa có;
không ghi khóa vào database và không ghi đè trạng thái nguồn đã tồn tại.
Trang Số dư ví hiển thị ví Sunnycapcut riêng với Bảo Thắng/CANBOSO.

Trong Sản phẩm, chọn Sunnycapcut rồi Đồng bộ để lấy danh mục.
Sản phẩm mới được giữ ẩn cho admin duyệt theo chính sách đồng bộ hiện có.
Slug có tiền tố `sunnycapcut-`, tránh ghi đè sản phẩm cùng tên của nguồn khác.

- GET `/api/v2/telegram-buyer/products?key=...`: đọc danh mục.
- GET `/api/v2/telegram-buyer/balance?key=...`: đọc số dư; URL hiển thị luôn che khóa.
- POST `/api/v2/telegram-buyer/purchase`: gửi khóa trong JSON và `Idempotency-Key` của đơn.
- Không tự gửi lại lệnh mua khi lỗi server hoặc phản hồi giao hàng thiếu dữ liệu; chuyển đối soát.
- Các loại sản phẩm cần tham số bổ sung chưa có trong checkout đi qua luồng thủ công.

Đồng bộ CLI: `npm run sync:sunnycapcut` trong môi trường có runtime database và khóa riêng.
Không đưa khóa thật vào source, log hoặc fixture. Kiểm thử mua hàng dùng phản hồi giả.
