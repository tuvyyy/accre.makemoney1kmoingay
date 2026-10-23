# Khách đăng nhập lấy OTP và nhật ký để chủ shop đối chiếu

Phạm vi được chốt: tự ghi **khách, thiết bị/hồ sơ trình duyệt, phiên đăng nhập web, ngày giờ đăng nhập và yêu cầu OTP cho acc nào**. Chủ shop tự so sánh với Active sessions của ChatGPT rồi tự thu hồi. Nhật ký không khẳng định thời điểm đăng nhập ChatGPT hay tự gán mã phiên ChatGPT.

## Chỉ mở đăng ký, đăng nhập, OTP và admin

Hai trang `/register` và `/login` dùng một form tối giản: tên (khi đăng ký), SĐT Zalo, mật khẩu và xác nhận mật khẩu. Bỏ phần giới thiệu, trang trí lớn và thông tin bán hàng. Tài khoản tự đăng ký chờ shop duyệt; tài khoản do shop tạo tại `/admin/users` được duyệt ngay.

`STOREFRONT_MAINTENANCE_MODE=true` khóa trang chủ và mọi trang ngoài `/login`, `/register`, `/otp`, các đường dẫn admin và tài nguyên giao diện cần thiết. Mặc định cửa hàng đóng khi biến này chưa có; chỉ đặt `false` khi sẵn sàng công khai bán hàng. Khách tự nhập link sản phẩm, checkout, đơn hàng, tài khoản hay đường dẫn lạ đều nhận giao diện bảo trì với HTTP 503, không cache, có nút vào đăng nhập/OTP. API sản phẩm, đơn hàng, tài khoản mua hàng, voucher và cấu hình bán hàng cũng bị chặn. API admin, xác thực, OTP, cron và webhook giữ các cơ chế xác thực vốn có.

Cấu hình cho luồng hiện tại khi triển khai (sau khi áp dụng migration 072):

```dotenv
OTP_CUSTOMER_PORTAL_ENABLED=true
OTP_MAINTENANCE_MODE=false
STOREFRONT_MAINTENANCE_MODE=true
```

Hai chế độ bảo trì độc lập: `STOREFRONT_MAINTENANCE_MODE` đóng cửa hàng nhưng vẫn cho khách đăng nhập/lấy OTP; `OTP_MAINTENANCE_MODE` là công tắc dừng riêng cả OTP khi cần sửa hệ thống OTP. Không bật công tắc thứ hai trong luồng đang cho khách lấy OTP bình thường.

Kiểm tra cửa hàng đóng bằng `node scripts/check-storefront-maintenance-local.mjs`; kiểm tra đăng ký/duyệt/đăng nhập/lấy OTP và admin tự tạo khách bằng `node scripts/check-otp-portal-ui.mjs`. Tất cả chỉ chạy trên database thử ở 127.0.0.1. Chưa triển khai lên web thật.

## Bảo trì khi nâng cấp trên web thật

Đặt `OTP_MAINTENANCE_MODE=true` trong môi trường Production rồi deploy bản có chức năng này. Mặc định cờ tắt. Bảo trì áp dụng khu vực OTP và, khi bật luồng mới, hai trang đăng ký/đăng nhập dùng chung. Không thay đổi danh mục, đơn hàng, thanh toán hay worker.

- Khách mở `/otp` thấy thông báo bảo trì và nút liên hệ Zalo. Khi `OTP_CUSTOMER_PORTAL_ENABLED=true`, `/login` và `/register` cũng được bảo trì. Hai đường dẫn `/otp/login` và `/otp/register` chỉ chuyển về trang đăng nhập/đăng ký chung.
- API lấy mã, đăng nhập, đăng ký và danh sách acc trả `503 OTP_MAINTENANCE`, `Cache-Control: no-store`, `Retry-After: 60`. Phiên khách đang còn hạn cũng không được lấy OTP. API đăng xuất vẫn hoạt động để khách thoát phiên.
- Chỉ phiên admin thực sự còn hạn, đã MFA và có quyền `settings.write` (OWNER) được vào kiểm tra. Đăng nhập tại `/admin-login`, rồi mở `/otp` bằng cùng trình duyệt. Có dải thông báo xác nhận khách vẫn đang bị bảo trì.
- Quyền kiểm tra của admin chỉ đi qua lớp bảo trì. Khi bật luồng khách mới, bạn vẫn cần đăng nhập một tài khoản khách đã duyệt và cấp đúng gói để thử lấy OTP. Không tự bỏ qua hạn hay quyền của khách.
- Bảo trì hoạt động độc lập với `OTP_CUSTOMER_PORTAL_ENABLED`, nên có thể bật trước khi áp dụng migration 072. Không cần migration mới chỉ để bật bảo trì.

Khi nâng cấp xong: áp dụng migration 072, chuẩn bị SĐT khách/gói thật, đặt `OTP_CUSTOMER_PORTAL_ENABLED=true` và `OTP_MAINTENANCE_MODE=false`, rồi deploy để mở lại. Khách vào link `/otp` sẽ phải đăng ký hoặc đăng nhập. Thay biến môi trường cần deploy lại để có hiệu lực. Bảo trì không đăng xuất các phiên ChatGPT đang dùng.

Bản kiểm tra bảo trì riêng, với dữ liệu và phiên OWNER giả trong database tạm:

```powershell
node scripts/otp-portal-local.mjs --maintenance
# Ở cửa sổ khác, khi server đã sẵn sàng:
node scripts/check-otp-maintenance-local.mjs
```

Khách xem tại <http://127.0.0.1:3018/otp>. Bản này tắt hoàn toàn bypass admin local; kiểm tra dùng phiên admin giả có hash/MFA trong PostgreSQL, không dùng cookie có mặt là coi như admin. Không in token phiên ra màn hình. Database/thông tin kết nối tạm ở `.secrets/otp-maintenance-preview/`; ảnh ở `artifacts/otp-maintenance-preview/`.

## Bản thử riêng trên máy

Docker Desktop cần đang chạy. Tại thư mục dự án:

```powershell
node scripts/otp-portal-local.mjs
```

- Khách: <http://127.0.0.1:3017/otp>
- Admin bản thử: <http://127.0.0.1:3017/admin/users> — đúng trang Người dùng sẵn có của hệ thống.
- SĐT giả khách A: `0900000001`; khách B: `0900000002`.
- SĐT giả khách chờ duyệt: `0900000003`.
- Mật khẩu các khách giả: `OtpLocalTest!2026`.

Đây chỉ là tài khoản web giả để thử đăng nhập, duyệt, hết hạn và nhật ký; không phải tài khoản ChatGPT hoặc SĐT Zalo đã xác minh. Sau khi đăng nhập, nhập email acc giả `shared@preview.invalid` để thử lấy mã hoặc `expired@preview.invalid` để xem chặn hết hạn.

Launcher tạo PostgreSQL trong container riêng, chỉ mở cổng trên 127.0.0.1, áp dụng fixture và migration mới. Các khóa trong file `.env*` được đặt rỗng trước khi Next nạp môi trường, rồi chỉ cấp kết nối/khóa giả cho bản thử. Không khởi động worker, tunnel, thanh toán hay Telegram. Dòng Next báo `Environments: .env.local` chỉ báo đã tìm thấy file, không có nghĩa các giá trị thật được dùng.

Database tạm mất khi dừng launcher bằng Ctrl+C. Mỗi lần chạy lại tạo bộ dữ liệu giả mới. Cổng mặc định 3017; có thể chọn `--port=3018`. Thông tin kết nối giả được ghi trong `.secrets/otp-portal-preview/`, không commit hoặc triển khai thư mục đó.

Chạy kiểm tra khi preview đang mở:

```powershell
node scripts/check-otp-portal-local.mjs
node scripts/check-otp-portal-ui.mjs
```

Các script chỉ chấp nhận database tên `accre_otp_preview` trên 127.0.0.1 và container do launcher tạo. Kiểm tra dữ liệu có thay đổi gói/khách giả, không truy cập ChatGPT thật. Script UI khôi phục gói A để tiếp tục xem giao diện.

## Luồng sử dụng

1. Khách tự đăng ký bằng tên, SĐT Zalo và mật khẩu tại **trang `/register` có sẵn của shop**, chờ chủ shop duyệt tại **`/admin/users`**; hoặc chủ shop bấm **Tạo tài khoản** ngay trên trang Người dùng này để tạo bằng SĐT, được duyệt ngay. SĐT `+84` được chuẩn hóa về `0` và không cho đăng ký trùng. Tạo/duyệt/khóa dùng chung API `/api/admin/users`.
2. Khách đăng nhập tại **trang `/login` có sẵn của shop** bằng SĐT Zalo và mật khẩu, rồi tự chuyển thẳng tới **giao diện nhập email lấy OTP cũ tại `/otp`**. Giữ thiết kế nâu/vàng của hai trang shop, không có form đăng ký/đăng nhập OTP riêng. SĐT dùng đăng nhập web; email trên trang OTP là email acc được cấp. Ghi nhớ mặc định 30 ngày; bỏ chọn dùng phiên ngắn 12 giờ, hết hạn sau 2 giờ không hoạt động. Form có nút liên hệ shop qua Zalo, không dùng OAuth Zalo.
3. Ngay trên `/admin/users`, bấm **Gói OTP & nhật ký** ở dòng khách cần quản lý, nhập email acc đã có trong kho OTP và đặt ngày giờ hết hạn theo Việt Nam. Mỗi khách có hạn riêng cho từng acc, kể cả khi nhiều khách dùng chung một acc. Giữ nguyên danh sách, tìm kiếm và bộ lọc trạng thái của trang Người dùng hiện có.
4. Mỗi yêu cầu OTP kiểm tra đăng nhập, phê duyệt, quyền cấp, trạng thái acc và hạn ngay trên máy chủ. Có giới hạn tần suất và CSRF. Trước khi trả mã, quyền được kiểm tra lại cùng lúc ghi nhật ký thành công.
5. Khách hết hạn vẫn đăng nhập web được nhưng không lấy OTP; gia hạn đúng gói mở lại quyền. Nút “Ngừng cấp OTP” trong admin chỉ dừng quyền lấy mã.
6. Admin lọc nhật ký theo khách, acc và khoảng ngày, xem ngày giờ đầy đủ (UTC+7), browser/OS, mã thiết bị và mã phiên web; có nút sao chép thông tin để đối chiếu thủ công.

Không có ô nhập tên thiết bị. Thông tin trình duyệt, hệ điều hành và loại thiết bị được ghi tự động. Thiết bị được nhận diện bằng cookie HttpOnly do web cấp, ràng buộc với khách. Cùng hồ sơ trình duyệt đăng nhập lại giữ mã thiết bị nhưng có phiên web mới. Đổi trình duyệt, xóa cookie, dùng ẩn danh hoặc máy khác có thể sinh mã thiết bị mới. Không có giới hạn cứng số thiết bị trong luồng này. Admin có liên kết mở Zalo của khách từ SĐT đã lưu.

Lưu vết bao gồm đăng nhập/đăng xuất web, yêu cầu OTP thành công/bị chặn/lỗi, acc liên quan nếu thuộc gói của khách. Không lưu mã OTP, mật khẩu hay khóa TOTP trong nhật ký. Nhật ký và phiên cũ được giữ sau khi đăng xuất/hết hạn; bảng sự kiện chặn sửa/xóa. Mật khẩu hash Argon2; token đăng nhập và token thiết bị chỉ lưu hash.

## Chuẩn bị đưa lên thật khi chủ shop quyết định

Mặc định `OTP_CUSTOMER_PORTAL_ENABLED` **tắt**. Chưa có thay đổi database production, chưa deploy và chưa thu hồi phiên ChatGPT thật.

1. Sao lưu và kiểm tra bản test. Dùng Preview với database/cấu hình riêng nếu test trên Vercel; không dùng chung database production.
2. Trên database thật đã có migrations trước đó và schema `otp.accounts`, áp dụng riêng `supabase/migrations/072_otp_customer_portal.sql`. Đây là migration thêm cột/bảng/chỉ mục; không sửa các acc, khách, mật khẩu, quyền OTP cũ hay nội dung giao hàng.
3. Chuẩn bị tài khoản khách và cấp gói có hạn. Dữ liệu khách cũ trong `otp.customers/account_grants` không được tự coi là tài khoản shop `private.customers`; cần đối chiếu và cấp lại đúng người.
4. Deploy bản mới với `OTP_CUSTOMER_PORTAL_ENABLED=true` ở môi trường Production khi đã sẵn sàng. `/otp` buộc vào `/login`; form `/login` và `/register` dùng chung API `/api/auth/login` và `/api/auth/register`, không tạo hệ thống tài khoản thứ hai. `/api/otp` không còn đường lấy mã chỉ bằng email. Thiếu migration sẽ báo lỗi, không tự quay về cấp mã công khai. Khi chưa bật cờ, đăng ký/đăng nhập email của shop giữ hành vi cũ.
5. Chủ shop chủ động chọn thời điểm thu hồi các phiên ChatGPT cũ. Việc này độc lập với phiên web; khách dùng link `/otp`, đăng ký hoặc đăng nhập rồi mới lấy mã.
6. Kiểm tra một khách trước, xác nhận gói/hạn/nhật ký rồi chuyển các khách còn lại. Không tắt cờ để rollback sau khi đã áp dụng kiểm soát truy cập vì tắt cờ khôi phục luồng OTP công khai cũ. Nếu cần dừng cấp mã khi xử lý lỗi, tạm dừng acc bằng trạng thái DISABLED trong kho OTP và giữ kiểm tra đăng nhập.

Admin duy nhất để quản lý khách là **`/admin/users`**. Đường dẫn phụ `/admin/otp/customers` chuyển về trang này. Đường dẫn thử cũ `/otp/local-admin` cũng chỉ chuyển về `/admin/users` khi đúng môi trường local; Production vẫn trả 404. Admin thật vẫn qua phiên admin, MFA, CSRF và quyền `customers.read/customers.write` như hệ thống sẵn có. Quyền chỉ đọc không hiện nút tạo/sửa/cấp gói.

## Kiểm tra đã chuẩn bị

- Quyền truy cập API, CSRF, chờ duyệt và ghi nhớ phiên.
- Gói hết hạn trong khi đang đăng nhập; B dùng chung acc vẫn có quyền riêng.
- Gói đổi hạn trong lúc yêu cầu đang xử lý; kiểm tra lại trước khi trả OTP.
- Gia hạn, ngừng cấp quyền, tạo bằng SĐT, đăng ký rồi duyệt.
- Lịch sử theo khách, ngày giờ và mã thiết bị giữ qua lần đăng nhập lại; không lưu OTP/secret.
- PostgreSQL runtime role không phải owner, RLS và nhật ký append-only.
- Giao diện máy tính/điện thoại, đăng nhập SĐT → OTP cũ, CSRF trên trang cũ, ghi nhớ sau tải lại và đăng xuất.

Ảnh kiểm tra nằm trong `artifacts/otp-portal-preview/`; kết quả API trong `.secrets/otp-portal-preview/check-result.json`.
