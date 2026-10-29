# Khách đăng nhập lấy OTP và nhật ký để chủ shop đối chiếu

Phạm vi được chốt: tự ghi **khách, thiết bị/hồ sơ trình duyệt, phiên đăng nhập web, ngày giờ đăng nhập và yêu cầu OTP cho acc nào**. Chủ shop tự so sánh với Active sessions của ChatGPT rồi tự thu hồi. Nhật ký không khẳng định thời điểm đăng nhập ChatGPT hay tự gán mã phiên ChatGPT.

## Chỉ mở đăng ký, đăng nhập, OTP và admin

Hai trang `/register` và `/login` dùng một form tối giản, giữ nền nâu đậm, chữ vàng kem, nút vàng và khung vintage giống trang OTP: tên (khi đăng ký), SĐT Zalo, mật khẩu và xác nhận mật khẩu. Bỏ phần giới thiệu lớn và thông tin bán hàng. Tài khoản tự đăng ký chờ shop duyệt; tài khoản do shop tạo tại `/admin/users` được duyệt ngay.

`STOREFRONT_MAINTENANCE_MODE=true` khóa trang chủ và mọi trang ngoài `/login`, `/register`, `/otp`, các đường dẫn admin và tài nguyên giao diện cần thiết. Mặc định cửa hàng đóng khi biến này chưa có; chỉ đặt `false` khi sẵn sàng công khai bán hàng. Khách tự nhập link sản phẩm, checkout, đơn hàng, tài khoản hay đường dẫn lạ đều nhận giao diện bảo trì với HTTP 503, không cache, có nút vào đăng nhập/OTP. API sản phẩm, đơn hàng, tài khoản mua hàng, voucher và cấu hình bán hàng cũng bị chặn. API admin, xác thực, OTP, cron và webhook giữ các cơ chế xác thực vốn có.

Cấu hình cho luồng hiện tại khi triển khai (sau khi áp dụng migration 072):

```dotenv
OTP_CUSTOMER_PORTAL_ENABLED=true
OTP_MAINTENANCE_MODE=false
STOREFRONT_MAINTENANCE_MODE=true
```

Hai chế độ bảo trì độc lập: `STOREFRONT_MAINTENANCE_MODE` đóng cửa hàng nhưng vẫn cho khách đăng nhập/lấy OTP; `OTP_MAINTENANCE_MODE` là công tắc dừng riêng cả OTP khi cần sửa hệ thống OTP. Không bật công tắc thứ hai trong luồng đang cho khách lấy OTP bình thường.

Để kiểm tra cửa hàng đóng, khởi động bản thử bằng `npm run otp:local -- --storefront-maintenance`, rồi chạy `node scripts/check-storefront-maintenance-local.mjs`; kiểm tra đăng ký/duyệt/đăng nhập/lấy OTP và admin tự tạo khách bằng `node scripts/check-otp-portal-ui.mjs`. Tất cả chỉ chạy trên database thử ở 127.0.0.1. Chưa triển khai lên web thật.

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
npm run otp:local
```

Lệnh này không cần `.env.local`. `npm run dev` là luồng riêng, cần cấu hình
database và secret trong `.env.local` theo README.

- Khách: <http://127.0.0.1:3017/otp>
- Trang chủ dự án: <http://127.0.0.1:3017/> — mặc định không bảo trì trên bản local.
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

Trang `/otp` có thanh tài khoản phía trên khung lấy mã: tên khách, danh sách acc
được cấp, số ngày còn lại và ngày giờ hết hạn theo giờ Việt Nam. Chọn acc sẽ
điền email vào ô lấy mã. Hạn được hiển thị theo quyền cấp riêng của khách đối
với từng acc; ba ngày cuối có cảnh báo và liên kết gia hạn. Thanh thông tin
cập nhật mỗi phút và khi quay lại trang. Kiểm tra trên database thử bằng
`node scripts/check-otp-account-bar-local.mjs`.

1. Khách tự đăng ký tại **`/register`** bằng SĐT Zalo, email nhận mã và mật khẩu. Web gửi mã tới email; khách nhập đúng mã mới tạo tài khoản **PENDING**, chờ duyệt tại **`/admin/users`**. Email chỉ dùng để xác thực khi đăng ký, đăng nhập vẫn bằng SĐT + mật khẩu. Chủ shop bấm **Tạo tài khoản** ngay trên trang Người dùng để tạo hộ bằng SĐT, được duyệt ngay, không bắt buộc email. Cả hai luồng không yêu cầu họ tên; khách mới dùng SĐT làm tên hiển thị trong dữ liệu hiện có. SĐT `+84` được chuẩn hóa về `0` và không cho đăng ký trùng. Tạo/duyệt/khóa dùng chung API `/api/admin/users`.
2. Khách đăng nhập tại **trang `/login` có sẵn của shop** bằng SĐT Zalo và mật khẩu, rồi tự chuyển thẳng tới **giao diện nhập email lấy OTP cũ tại `/otp`**. Giữ thiết kế nâu/vàng của hai trang shop, không có form đăng ký/đăng nhập OTP riêng. SĐT dùng đăng nhập web; email trên trang OTP là email acc được cấp. Ghi nhớ mặc định 30 ngày; bỏ chọn dùng phiên ngắn 12 giờ, hết hạn sau 2 giờ không hoạt động. Form có nút liên hệ shop qua Zalo, không dùng OAuth Zalo.
3. Ngay trên `/admin/users`, bấm **Gói OTP & nhật ký** ở dòng khách cần quản lý, nhập email acc đã có trong kho OTP và đặt ngày giờ hết hạn theo Việt Nam. Mỗi khách có hạn riêng cho từng acc, kể cả khi nhiều khách dùng chung một acc. Giữ nguyên danh sách, tìm kiếm và bộ lọc trạng thái của trang Người dùng hiện có.
4. Mỗi yêu cầu OTP kiểm tra đăng nhập, phê duyệt, quyền cấp, trạng thái acc và hạn ngay trên máy chủ. Có giới hạn tần suất và CSRF. Trước khi trả mã, quyền được kiểm tra lại cùng lúc ghi nhật ký thành công.
5. Khách hết hạn vẫn đăng nhập web được nhưng không lấy OTP; gia hạn đúng gói mở lại quyền. Nút “Ngừng cấp OTP” trong admin chỉ dừng quyền lấy mã.
6. Admin lọc nhật ký theo khách, acc và khoảng ngày, xem ngày giờ đầy đủ (UTC+7), browser/OS, mã thiết bị và mã phiên web; có nút sao chép thông tin để đối chiếu thủ công.

Không có ô nhập tên thiết bị. Thông tin trình duyệt, hệ điều hành và loại thiết bị được ghi tự động. Thiết bị được nhận diện bằng cookie HttpOnly do web cấp, ràng buộc với khách. Cùng hồ sơ trình duyệt đăng nhập lại giữ mã thiết bị nhưng có phiên web mới. Đổi trình duyệt, xóa cookie, dùng ẩn danh hoặc máy khác có thể sinh mã thiết bị mới. Không có giới hạn cứng số thiết bị trong luồng này. Admin có liên kết mở Zalo của khách từ SĐT đã lưu.

SĐT Zalo hiện là thông tin khách khai báo, chưa xác minh quyền sở hữu hoặc liên kết UID Zalo. Nút liên hệ chỉ mở chat với shop. Chưa tích hợp gửi OTP trong Zalo. Nếu triển khai kênh này, cần Zalo OA, ứng dụng được cấp quyền/webhook, bước xác minh liên kết khách với UID và kiểm tra gói/hạn trước mỗi lần cấp mã. Việc chọn loại tin gửi mã ChatGPT phải đáp ứng điều kiện của Zalo; không mặc định coi mã dịch vụ bên thứ ba là mẫu OTP đăng nhập của shop. Tham khảo [OA OpenAPI và các loại tin](https://oa.zalo.me/home/documents/guides/tong-quan-cac-loai-tin-nhan-tren-zalo-official-account-_3651713298729094511?tab=library), [ZBS Template Message](https://zalo.solutions/business-message/guidelines/intro).

## Xác thực email khi đăng ký

### Tạm tắt bước admin duyệt

Đặt **`CUSTOMER_APPROVAL_REQUIRED=false`** trong môi trường server. Khách mới nhập đúng mã email được tạo **APPROVED** và có thể đăng nhập ngay, không cần admin duyệt. Khách PENDING đã xác thực email, vẫn đang hoạt động, cũng được kích hoạt khi đăng nhập đúng mật khẩu. Không tự mở lại khách REJECTED/bị khóa; không bỏ qua xác thực email và không tự cấp acc/gói OTP. Quyền OTP và ngày hết hạn vẫn kiểm tra như trước.

Đặt `CUSTOMER_APPROVAL_REQUIRED=true` (hoặc bỏ biến) để bật lại duyệt cho đăng ký mới. Khách đã được kích hoạt giữ trạng thái của họ. Bản local hiện đã đặt false; khi tự deploy lên Vercel, cần đặt biến tương ứng ở môi trường muốn áp dụng. Preview Gmail đọc biến này từ `.env.local`; fixture SMTP giả vẫn bật duyệt để kiểm tra luồng cũ. Kiểm tra cả hai chế độ, trạng thái khóa/từ chối và quyền OTP bằng `node --conditions=react-server --import=tsx scripts/check-customer-approval-local.mjs`; script chỉ tạo dữ liệu giả trong DB preview, không gửi email. Script UI tương ứng `node scripts/check-customer-approval-ui-local.mjs` cũng chặn gửi thư bằng mock.

Áp dụng thêm migration **073_registration_email_verification.sql** sau 072. Migration thêm cột `email_verified_at` và bảng challenge có RLS; không sửa trạng thái hay phiên của khách cũ. Khách tạo hộ bởi admin giữ luồng hiện tại.

Form đăng ký có hai bước gọn, giữ tone nâu/vàng. Bước đầu bấm **Nhận mã xác thực**; bước sau nhập 6 chữ số, có gửi lại sau 60 giây và đổi thông tin. Mã hiệu lực 10 phút, chỉ dùng một lần, tối đa 5 lần nhập sai. Challenge ràng buộc email + SĐT + cookie HttpOnly của trình duyệt; gửi lại thành công hủy challenge trước của trình duyệt. Tạo khách và tiêu thụ mã trong cùng transaction/row lock để ngăn dùng lại hoặc đăng ký đồng thời. Không lưu password trước bước xác thực; mã và token chỉ lưu hash. Email đã dùng không tạo thêm khách. Xác thực email không xác thực SĐT hay tài khoản Zalo.

Máy chủ giới hạn gửi mã theo IP, email, SĐT và thời gian chờ; toàn bộ API dùng CSRF và no-store. Lỗi nhà cung cấp không trả nội dung nhạy cảm, không tự bỏ qua xác thực, không cấp challenge hợp lệ mới. API không trả mã, không ghi mã vào nhật ký. Nhà cung cấp chấp nhận gửi thư chưa đồng nghĩa thư chắc chắn vào Inbox; giao diện nhắc kiểm tra thư rác.

Cấu hình Gmail/SMTP trong **docs/registration-email.env.example**: `AUTH_EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (mật khẩu ứng dụng, không phải mật khẩu Gmail thường). Bắt buộc TLS cho SMTP thật. Gmail cần bật xác minh hai bước và tài khoản đủ điều kiện tạo mật khẩu ứng dụng; xem [hướng dẫn Google](https://support.google.com/accounts/answer/185833?hl=vi). Có thể dùng Resend hiện có bằng `RESEND_API_KEY` + `AUTH_EMAIL_FROM` và để `SMTP_HOST` trống; Resend cần xác thực tên miền gửi. Không đưa khóa/mật khẩu vào chat hay biến NEXT_PUBLIC.

Với Gmail shop, chạy **`node scripts/configure-registration-gmail.mjs`** trong terminal tương tác. Script hỏi địa chỉ Gmail và mật khẩu ứng dụng ở ô được che, chỉ cập nhật 5 biến email trong `.env.local`, không in secret và không gửi thư. Khởi động lại app để nạp cấu hình. Khi chủ shop tự deploy Vercel cần đưa 5 biến này vào cấu hình server của môi trường định deploy. Không đưa mật khẩu Gmail thường vào script.

Preview mặc định chỉ gửi tới SMTP giả trên 127.0.0.1, lưu hộp thư thử riêng trong `.secrets/otp-portal-preview/emails.json`; không gửi email ra ngoài. Kiểm tra tự động bằng `node scripts/check-registration-email-local.mjs`, sau đó chạy script kiểm tra portal và UI.

Để tự thao tác với Gmail thật, dừng preview cũ và chạy **`node scripts/otp-portal-local.mjs --gmail`**. Chế độ này chỉ đọc 5 biến gửi thư trong `.env.local`, vẫn tạo database thử riêng, không nạp thông tin database production hoặc khóa dịch vụ khác. Mỗi lần chạy launcher tạo database thử mới. Người dùng bấm nhận mã sẽ được gửi thư thật qua Gmail; form không hiện thông báo hộp thư giả nữa. Các script kiểm tra đăng ký tự động bị chặn trong chế độ Gmail để tránh gửi email thật khi chạy test. Chưa deploy production.

Lưu vết bao gồm đăng nhập/đăng xuất web, yêu cầu OTP thành công/bị chặn/lỗi, acc liên quan nếu thuộc gói của khách. Không lưu mã OTP, mật khẩu hay khóa TOTP trong nhật ký. Nhật ký và phiên cũ được giữ sau khi đăng xuất/hết hạn; bảng sự kiện chặn sửa/xóa. Mật khẩu hash Argon2; token đăng nhập và token thiết bị chỉ lưu hash.

## Chuẩn bị đưa lên thật khi chủ shop quyết định

Mặc định `OTP_CUSTOMER_PORTAL_ENABLED` **bật** khi thiếu cấu hình. Phải áp dụng migrations 072 và 073 trước khi triển khai, cấu hình email gửi mã đăng ký. `/otp` và `/api/otp` luôn yêu cầu phiên khách đã đăng nhập; không còn nhánh cấp OTP công khai dù cờ bị tắt. Chưa có thay đổi database production, chưa deploy và chưa thu hồi phiên ChatGPT thật.

1. Sao lưu và kiểm tra bản test. Dùng Preview với database/cấu hình riêng nếu test trên Vercel; không dùng chung database production.
2. Trên database thật đã có migrations trước đó và schema `otp.accounts`, áp dụng riêng `supabase/migrations/072_otp_customer_portal.sql`. Đây là migration thêm cột/bảng/chỉ mục; không sửa các acc, khách, mật khẩu, quyền OTP cũ hay nội dung giao hàng.
3. Chuẩn bị tài khoản khách và cấp gói có hạn. Dữ liệu khách cũ trong `otp.customers/account_grants` không được tự coi là tài khoản shop `private.customers`; cần đối chiếu và cấp lại đúng người.
4. Deploy bản mới với `OTP_CUSTOMER_PORTAL_ENABLED=true` ở môi trường Production khi đã sẵn sàng. `/otp` buộc vào `/login`; form `/login` và `/register` dùng chung API `/api/auth/login` và `/api/auth/register`, không tạo hệ thống tài khoản thứ hai. `/api/otp` không còn đường lấy mã chỉ bằng email. Thiếu migration sẽ báo lỗi, không tự quay về cấp mã công khai. Khi chưa bật cờ, đăng ký/đăng nhập email của shop giữ hành vi cũ.
5. Chủ shop chủ động chọn thời điểm thu hồi các phiên ChatGPT cũ. Việc này độc lập với phiên web; khách dùng link `/otp`, đăng ký hoặc đăng nhập rồi mới lấy mã.
6. Kiểm tra một khách trước, xác nhận gói/hạn/nhật ký rồi chuyển các khách còn lại. Tắt cờ không khôi phục việc lấy OTP công khai. Nếu cần dừng cấp mã khi xử lý lỗi, bật `OTP_MAINTENANCE_MODE=true` hoặc tạm dừng acc bằng trạng thái DISABLED trong kho OTP. Phiên được ghi nhớ còn hợp lệ được vào thẳng OTP; trình duyệt mới/chưa đăng nhập phải qua `/login`.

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
