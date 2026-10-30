# Nguồn API đã ngắt

Đã ngắt SUMISTORE, HATDE (HATDESHOP), GPT_GIA_RE, HIT_MEOW,
LEHAI_PREMIUM, BLACKHATWORLD (BHW), VIOTP.

- Không xuất hiện trong danh sách nguồn API hoặc trang số dư.
- Không đồng bộ, mua hoặc giao hàng tự động qua các API này; các đường dẫn đồng bộ cũ dừng trước khi chạy.
- Sản phẩm dùng API đã ngắt không nhận đơn mới, cả website và Telegram. Hàng có sẵn trong kho nội bộ tiếp tục dùng luồng LOCAL_INVENTORY.
- Giữ dữ liệu đơn cũ và định dạng nội dung đã giao để admin tra cứu, đối soát và xử lý thủ công.
- Bảo Thắng/CANBOSO và giao thủ công không thay đổi.

Chính sách ngắt kết nối nằm trong `lib/product-providers/disconnected.ts`.
Không bật lại bằng biến môi trường hoặc đồng bộ script cũ.
