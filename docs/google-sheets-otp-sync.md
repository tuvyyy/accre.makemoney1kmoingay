# Đồng bộ Google Sheets (`ACC SHARE`) vào tab Sheet đồng bộ cách ly

Tích hợp cho phép bạn nhập/sửa trên Google Sheets (kể cả trên app Google Sheets của iPhone) rồi đồng bộ các tài khoản **`Loại = ACC SHARE`** sang **một tab riêng trên Web Admin** tại `/admin/otp/google-sheet` (**Sheet đồng bộ**).

- **Cách ly hoàn toàn với bảng cũ**: Dữ liệu từ Google Sheets lưu riêng trong tab **Sheet đồng bộ** (Pass & 2FA mã hóa AES-256-GCM). **Bảng quản lý cũ (`/admin/otp`) và quyền lấy OTP hiện tại của khách không bị thay đổi** cho đến khi bạn tự bấm **Áp dụng acc này** hoặc **Áp dụng tất cả lên bảng chính**.
- **Chỉ lọc acc `Loại = ACC SHARE`** (acc dùng chung màu vàng) và **chỉ lấy các hàng đang hiển thị**; tự bỏ qua các hàng đã ẩn (ẩn tay hoặc ẩn theo bộ lọc) và bỏ qua `BHF`, `BH7D` (acc dùng riêng màu trắng).
- **Giữ nguyên chế độ Riêng tư (Private)** cho file Google Sheets.
- **Xử lý ô gộp dọc (merged cells)** tự động cho các cột `Email`, `Pass`, `2FA`, `Date`, `Date mua`, `Sống/ Đi`, `Loại`.

## Bước 1: Thêm khóa bí mật trên Vercel

1. Tạo chuỗi ngẫu nhiên ≥ 16 ký tự (khuyên dùng 32+ ký tự).
2. Vào **Vercel Dashboard → Project `accre-shop` → Settings → Environment Variables** → thêm:
   - Key: `GOOGLE_SHEETS_SYNC_SECRET`
   - Value: chuỗi bí mật vừa tạo
3. **Redeploy** bản mới nhất để Vercel nạp biến môi trường.

## Bước 2: Cột `SĐT` trên Google Sheet (tự động tạo & điền ngược)

- Script sẽ tự động khớp tên cột `Khách` với danh sách khách trên web (`/admin/users`) và các tên bạn đã ghép trong tab **Sheet đồng bộ**.
- Nếu Google Sheet chưa có cột `SĐT`, script sẽ **tự chèn cột `SĐT`** (định dạng Văn bản thuần `@` giữ nguyên số `0` đầu) ngay cạnh cột `Khách`, rồi tự điền vào các ô `SĐT` còn trống trên những dòng `ACC SHARE` đang hiển thị (không ghi đè ô đã có sẵn dữ liệu).

## Bước 3: Dán script vào Google Sheets

1. Mở Google Sheets → **Tiện ích mở rộng (Extensions) → Apps Script**.
2. Dán toàn bộ [scripts/google-sheets-otp-sync.gs](../scripts/google-sheets-otp-sync.gs) vào `Code.gs` → bấm **Lưu**.
3. Tải lại Google Sheets → mở menu **`AccRe Sync → Cấu hình URL & Secret`**:
   - URL: `https://accre-shop.vercel.app/api/integrations/google-sheets/otp-sync`
   - Secret: đúng `GOOGLE_SHEETS_SYNC_SECRET` ở Bước 1
   - Tên tab: `GPT PLUS`
4. Bấm **`AccRe Sync → Đồng bộ sang tab Sheet đồng bộ`** → kiểm tra kết quả trên web tại `/admin/otp/google-sheet`.
5. Khi chạy ổn, bấm **`AccRe Sync → Bật tự động đồng bộ mỗi 5 phút`**.
