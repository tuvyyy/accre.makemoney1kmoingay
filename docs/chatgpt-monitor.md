# Bộ kiểm tra Plus hàng loạt

Trong **Quản lý 2FA OTP → Tài khoản → Nhập lô kiểm tra Plus**, dán mỗi dòng `email|mật khẩu`. Hệ thống ghép theo email, dùng 2FA đã lưu. Acc mới cần `email|mật khẩu|2FA`. Nếu mật khẩu chứa `|`, dùng dấu tab giữa các cột. Mỗi lần tối đa 500 dòng, toàn bộ lô được lưu trong một giao dịch.

Với một acc có sẵn, mở **Chỉnh sửa tài khoản → Mật khẩu ChatGPT** và bấm **Lưu & kiểm tra Plus**. Mật khẩu được mã hóa cùng lúc lưu thay đổi và xếp lịch kiểm tra, dùng 2FA đã có. Để trống ô mật khẩu sẽ giữ nguyên mật khẩu cũ; mật khẩu đã lưu không được trả lại cho trình duyệt.

Chạy bộ kiểm tra trên máy/VPS có mạng liên tục:

```powershell
npm ci
npm run chatgpt:monitor
```

Cách khuyên dùng: `.env.local` chỉ cần `CHATGPT_MONITOR_API_URL=https://accre-shop.vercel.app` và `CHATGPT_MONITOR_WORKER_SECRET` (chuỗi ngẫu nhiên ≥ 32 ký tự, đặt cùng giá trị trong Vercel). Worker nhận việc và gửi kết quả qua `/api/cron/chatgpt-monitor/*`, mỗi request ký HMAC theo hành động, thời gian và nội dung; máy chạy worker không cần `DATABASE_URL` hay khoá mã hoá. Gói và ngày hết hạn được đọc từ dữ liệu tài khoản của chính acc trên chatgpt.com (nguồn của trang Billing), nếu không được mới đọc giao diện Settings.

Không đặt `CHATGPT_MONITOR_API_URL` thì worker dùng kết nối DB trực tiếp như cũ. Windows dùng Edge đã cài. Linux cần `npx playwright install chromium --with-deps` trước khi chạy. Tệp `.env.local` cần `DATABASE_URL`, `DELIVERY_ENCRYPTION_KEY_V1`, `OTP_ENCRYPTION_KEY_V1` khớp với website. Chạy thử một lượt với `npm run chatgpt:monitor -- --once`. Không chạy nhiều bản trên cùng máy.

Windows có thể chạy nền bằng `powershell -NoProfile -File scripts/start-chatgpt-monitor.ps1`. Log trạng thái nằm trong `.secrets/chatgpt-monitor.*.log`. Để tự bật lại sau khi khởi động máy, chạy một lần `powershell -NoProfile -File scripts/register-chatgpt-monitor-task.ps1`. Lệnh này tạo task "AccRe ChatGPT Monitor", chạy khi đăng nhập Windows và mỗi 15 phút; nếu worker đang chạy thì task bỏ qua.

Trang OTP của khách chỉ đọc kết quả đã lưu (gói, ngày hết hạn, lần kiểm tra). Nếu kết quả cũ hơn 6 giờ, trang đưa acc lên đầu hàng chờ, mỗi acc tối đa một lần mỗi giờ. Trang không tự kiểm tra ChatGPT.

Kết nối một acc mẫu với sự tham gia của chủ acc: `npm run chatgpt:connect -- --account-id=<UUID>`. Tiến trình mở Edge riêng, chủ acc tự đăng nhập/xác minh. Sau khi chủ acc xác nhận đã xong, quản trị viên gửi JSON `{"action":"check","nonce":"<giá trị mới>"}` vào `.secrets/chatgpt-connect-<UUID>.control.json`. Tiến trình chỉ đọc thông tin gói khi nhận tín hiệu này; không tự nhập thông tin đăng nhập hoặc xử lý CAPTCHA. Trạng thái nằm trong tệp `.status.json` tương ứng. Tín hiệu lỗi hoặc bước đọc thất bại không đóng trình duyệt; phiên được mã hóa và lưu vào cơ sở dữ liệu khi khớp email và nhận diện được gói. Cần kiểm chứng khả năng dùng lại phiên trước khi coi kết nối này là đã hoạt động tự động.

Bộ kiểm tra chạy tuần tự, mở phiên riêng cho mỗi acc, kiểm tra lại mỗi 6 giờ. Mật khẩu và phiên đăng nhập được mã hóa AES-256-GCM trong cơ sở dữ liệu; không lưu cookie vào tệp hay ghi mật khẩu, OTP, nội dung trang vào log. Website Vercel hiển thị trạng thái và xếp lịch; tiến trình kiểm tra trình duyệt chạy trên máy/VPS. Khi máy tắt hoặc mất mạng, bảng báo bộ kiểm tra offline và công việc chờ lại.

Kết quả chỉ được xác nhận khi đọc được email đúng và tên gói hiện tại từ phần cài đặt tài khoản. Ngày gia hạn/hết hạn chỉ được ghi khi trang cung cấp ngày cụ thể. Ngày gia hạn được ghi rõ là gia hạn, không coi đó là ngày mất Plus. Gói không có ngày hiển thị vẫn có thể được theo dõi trạng thái.

CAPTCHA, xác minh email, sai mật khẩu/2FA và giao diện chưa nhận diện được được ghi thành trạng thái cần kiểm tra lại. Bộ kiểm tra không vượt CAPTCHA và không coi lỗi đăng nhập là Free. Chỉ lần chuyển từ Plus/Pro đã xác nhận sang Free mới hiện “Đã hết Plus”; bảng giữ kết quả gần nhất nếu lần kiểm tra tiếp theo lỗi.

Giới hạn: luồng đăng nhập và nhận diện giao diện cần kiểm chứng với acc thật sau khi nhập lô. Thay đổi giao diện ChatGPT có thể khiến bộ kiểm tra trả “Chưa đọc được gói”; không suy đoán trạng thái trong trường hợp đó.

Khi trang đầu trả HTTP 4xx/5xx, bộ kiểm tra dừng trước khi nhập thông tin đăng nhập và ghi `LOGIN_PAGE_UNAVAILABLE`. Không mở được trang đăng nhập cũng không được xem là sai mật khẩu/2FA hay hết Plus. Chẩn đoán chỉ ghi bước xử lý, mã HTTP và các cờ đã nhập email/mật khẩu/2FA; không ghi giá trị đăng nhập hoặc nội dung trang. Lượt kiểm chứng trên máy hiện tại ngày 20/10/2026 nhận HTTP 403 ngay từ trang đầu, nên chưa xác nhận được trạng thái Plus của acc thật.
