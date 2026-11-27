# Đồng bộ Google Sheets (`ACC SHARE`) lên Web OTP

Tích hợp cho phép bạn nhập/sửa trực tiếp trên file Google Sheets (kể cả trên app Google Sheets của iPhone) rồi tự động đồng bộ các tài khoản **`Loại = ACC SHARE`** sang hệ thống OTP trên web (`/admin/otp`, `/admin/users`, `/otp`).

- **Chỉ đồng bộ dòng có cột `Loại = ACC SHARE`** (acc dùng chung màu vàng). Các dòng `BHF`, `BH7D` (acc dùng riêng màu trắng) được bỏ qua tự động.
- **Giữ nguyên chế độ Riêng tư (Private)** cho Google Sheets; không cần mở công khai file chứa Pass/2FA.
- **Xử lý ô gộp dọc (merged cells)** tự động cho các cột `Email`, `Pass`, `2FA`, `Date`, `Date mua`, `Sống/ Đi`, `Loại`.

## Bước 1: Thêm khóa bí mật trên Vercel

1. Tạo một chuỗi ngẫu nhiên dài ít nhất 32 ký tự (ví dụ chạy trong PowerShell: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`).
2. Vào **Vercel Dashboard → Project `accre-shop` → Settings → Environment Variables**.
3. Thêm biến:
   - Key: `GOOGLE_SHEETS_SYNC_SECRET`
   - Value: chuỗi ngẫu nhiên vừa tạo
4. **Redeploy** bản mới nhất để Vercel nạp biến môi trường.

## Bước 2: Thêm cột `SĐT` trên Google Sheet

Trong tab `GPT PLUS`, thêm 1 cột tên **`SĐT`** (hoặc **`SĐT Zalo`**) ngay cạnh cột `Khách` (vị trí nào cũng được vì script tự tìm theo tên tiêu đề).

- Dòng khách nào **chưa kịp điền SĐT** sẽ được bỏ qua nhẹ nhàng (không làm lỗi acc).
- Dòng nào có SĐT nhưng khách **chưa đăng ký trên web** sẽ được báo danh sách cuối mỗi lần đồng bộ; ngay khi khách có tài khoản được duyệt trên web, lần đồng bộ tiếp theo sẽ tự gắn gói OTP.
- Nên định dạng cột `SĐT` là **Plain text (Văn bản thuần)** để Google Sheets không cắt số `0` ở đầu (server cũng đã tự xử lý trường hợp bị mất số `0` đầu cho SĐT 9 số).

## Bước 3: Dán script vào Google Sheets

1. Mở file Google Sheets của bạn → **Tiện ích mở rộng (Extensions) → Apps Script**.
2. Dán toàn bộ nội dung file [scripts/google-sheets-otp-sync.gs](../scripts/google-sheets-otp-sync.gs) vào `Code.gs` → bấm **Lưu**.
3. Tải lại trang Google Sheets → xuất hiện menu **`AccRe Sync`** trên thanh menu.
4. Bấm **`AccRe Sync → Cấu hình URL & Secret`**:
   - URL: `https://accre-shop.vercel.app/api/integrations/google-sheets/otp-sync`
   - Secret: đúng giá trị `GOOGLE_SHEETS_SYNC_SECRET` ở Bước 1.
   - Tên tab: `GPT PLUS`.
5. Bấm **`AccRe Sync → Đồng bộ lên Web (An toàn)`** để chạy thử lần đầu (Google sẽ hỏi cấp quyền cho chính script của bạn gửi HTTPS request).
6. Nếu chạy ok, bấm **`AccRe Sync → Bật tự động đồng bộ mỗi 5 phút`**.

## Hai chế độ đồng bộ

- **Đồng bộ lên Web (An toàn)** *(mặc định cho tự động 5 phút)*: Thêm mới & cập nhật acc `ACC SHARE` (Pass, 2FA, trạng thái `Sống/Đi`) và thêm/gia hạn gói cho khách đã khớp SĐT. **Không tự thu hồi** gói đang có trên web để tránh ảnh hưởng khách cũ khi bạn chưa điền đủ SĐT lên Sheet.
- **Đồng bộ & Thu hồi gói đã xóa**: Khi bạn đã điền đủ SĐT và muốn xóa dòng khách trên Sheet là thu hồi luôn quyền OTP trên web. Chế độ này chỉ thu hồi trên các acc mà mọi dòng khách đều đã khớp sạch (không có dòng thiếu SĐT hoặc lỗi).
