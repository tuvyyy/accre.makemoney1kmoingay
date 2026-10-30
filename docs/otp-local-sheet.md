# Bảng quản lý 2FA

Chạy Docker Desktop rồi `npm run otp:local`. Mở
<http://127.0.0.1:3017/admin/otp> hoặc `/admin/otp/sheet`.

- **Thêm hàng acc**: nhập email, Pass, 2FA rồi **Lưu acc**.
- **Thêm khách** dưới tài khoản: thêm dòng, chọn khách đã duyệt, chọn ngày bắt đầu/hết hạn rồi **Lưu**.
- Biểu tượng thùng rác cạnh khách: xác nhận **Xóa khỏi acc** để thu hồi quyền trên acc đó. Tài khoản web và nhật ký được giữ; có thể dùng **Thêm khách** để cấp lại sau.
- Cột **Tài Khoản** gộp Email, Pass, 2FA thành ba dòng. Bấm từng dòng để sao chép riêng. Mỗi tài khoản có hai nút chức năng **Thêm khách** và **Chỉnh sửa** bên dưới.
- Chỉnh trực tiếp khách/ngày, dùng Tab để chuyển ô. Mỗi dòng lưu riêng; các dòng đang sửa khác được giữ lại.
- Bảng chỉ có TT, Tài Khoản, Khách, Ngày bắt đầu, Ngày hết hạn, Đã dùng, Còn lại. Nút lưu chỉ hiện trong ô đang sửa, không có cột Lưu riêng.
- Mặc định chỉ hiện tài khoản `ACTIVE`. Dùng bộ lọc trạng thái để xem acc tạm dừng, Die hoặc tất cả; nhãn trạng thái nằm trong ô tài khoản. Acc không hoạt động không thêm khách/chỉnh hạn được. Bảng đọc lại trạng thái khi quay về tab và mỗi 30 giây, trừ lúc đang thao tác hoặc có dòng chưa lưu.
- Đã dùng/Còn lại tính tự động. Hết hạn tính đến cuối ngày đã chọn theo giờ Việt Nam.
- Dòng khách cập nhật trực tiếp `private.otp_access_grants`: trang OTP dùng cùng khách, acc và hạn; chưa tới ngày bắt đầu thì chưa lấy được mã.
- Pass và 2FA được che mặc định. Bấm biểu tượng mắt để xem; để trống khi sửa sẽ giữ bí mật đã lưu. Không lưu credential trong localStorage.

Trên Vercel, áp dụng `supabase/migrations/074_otp_management_sheet.sql` sau migration 072–073 trước khi triển khai code. Bảng mở ở `/admin/otp`; tổng quan cũ ở `/admin/otp/overview`, tab Tài khoản vẫn dùng cùng kho acc. Chỉ admin đã đăng nhập, xác thực MFA và có quyền quản lý khách mới mở được bảng. Đọc/copy Pass và 2FA yêu cầu quyền `settings.write`, CSRF và phiên đã xác thực gần đây.

Database local `accre_otp_preview` vẫn tách khỏi production. Dữ liệu thử được tạo lại khi khởi động lại launcher; không được chuyển fixture hoặc khóa mã hóa local lên Vercel.

Kiểm tra: `node scripts/check-otp-sheet-local.mjs` và
`npx vitest run tests/otp-sheet-policy.test.ts`.
