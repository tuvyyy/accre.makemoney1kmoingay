# acc re

Mini commerce bán tài khoản số và tài nguyên MMO, xây dựng bằng Next.js App
Router, TypeScript và Supabase PostgreSQL.

Customer UI sử dụng phong cách **Vintage Digital Merchant** với catalogue sản
phẩm dạng phong bì thư. Khu vực quản trị hỗ trợ quản lý sản phẩm, đơn hàng,
doanh thu, thanh toán, nguồn hàng, số dư kho và quá trình giao hàng.

> **Cảnh báo production:** dự án liên quan tiền thật và API mua hàng của nhà
> cung cấp. Không bật giao hàng tự động trước khi hoàn thành
> [production-security-checklist.md](docs/production-security-checklist.md).

## Chức năng chính

### Khách hàng

- Xem và lọc catalogue sản phẩm.
- Mở phong bì để xem chi tiết sản phẩm.
- Đăng ký, đăng nhập và đổi mật khẩu.
- Tài khoản mới phải được admin phê duyệt.
- Tạo đơn và thanh toán bằng QR payOS.
- Theo dõi trạng thái đơn theo thời gian thực.
- Chỉ xem nội dung giao hàng sau khi đơn đã được giao.
- Xem lịch sử đơn trong trang tài khoản.

### Quản trị

- Dashboard vận hành và doanh thu.
- Quản lý, đồng bộ, ẩn/hiện và phân loại sản phẩm theo kho.
- Quản lý đơn, cập nhật trạng thái và giao hàng thủ công.
- Theo dõi payment events và đối soát payOS.
- Theo dõi và xử lý fulfillment jobs.
- Kiểm tra API, số dư và trạng thái nguồn hàng.
- Duyệt hoặc từ chối tài khoản khách hàng.
- Đăng nhập admin bằng mật khẩu, TOTP MFA và CSRF protection.

## Công nghệ

- Next.js 16 App Router
- React + TypeScript
- Tailwind CSS 3
- Supabase PostgreSQL
- `postgres` cho kết nối database server-side
- `@payos/node` cho thanh toán và xác minh webhook
- Argon2 cho mật khẩu
- TOTP cho admin MFA
- AES-256-GCM cho nội dung giao hàng
- Vitest + ESLint + TypeScript

## Kiến trúc

```text
Browser
  |
  | Customer/Admin pages
  v
Next.js App Router
  |
  | Server routes only
  +--> PostgreSQL bằng botacc_runtime_login
  +--> payOS
  +--> Provider APIs
```

Các nguyên tắc quan trọng:

- Browser không kết nối trực tiếp tới các bảng nhạy cảm.
- Không sử dụng `SUPABASE_SERVICE_ROLE_KEY` trong runtime.
- Supabase được dùng như PostgreSQL được quản lý; ứng dụng không phụ thuộc
  Supabase browser client hoặc Data API.
- Dữ liệu đơn hàng, thanh toán, log, khách hàng và fulfillment nằm trong schema
  `private`.
- Catalogue công khai chỉ trả các trường sản phẩm an toàn.
- Nội dung giao hàng được mã hóa và chỉ trả khi đơn ở trạng thái
  `DA_GIAO_HANG`.

## Cấu trúc thư mục

```text
app/                         Pages và API routes
components/admin/            Giao diện quản trị
components/shop/             Giao diện và luồng customer
components/products/         Product card dạng phong bì
components/vintage/          Vintage shell, frame, header, drawer
lib/auth/                    Admin/customer authentication
lib/payments/                payOS client và payment processing
lib/product-providers/       Adapter cho từng kho
lib/security/                Crypto, password, audit, rate limit
lib/services/                Fulfillment và payment services
public/                      Logo, frame và texture assets
scripts/                     Setup, dev server, sync và kiểm tra
supabase/migrations/         PostgreSQL migrations
tests/                       Unit, integration và security tests
docs/                        Tài liệu vận hành và bảo mật
```

## Cài đặt local

Để thử riêng cổng OTP, mở Docker Desktop và chờ engine sẵn sàng, rồi chạy:

```powershell
npm run otp:local
```

Mở <http://127.0.0.1:3017/otp>. Bản thử tự tạo database và dữ liệu giả,
không cần `.env.local`. Xem tài khoản thử và hướng dẫn tại
[otp-customer-portal.md](docs/otp-customer-portal.md#bản-thử-riêng-trên-máy).
Trang chủ dự án mở tại <http://127.0.0.1:3017/>. Muốn thử màn hình bảo trì
cửa hàng, chạy `npm run otp:local -- --storefront-maintenance`.
Các bước bên dưới dành cho `npm run dev`, cần `.env.local` và database đã cấu hình.

### 1. Cài dependencies

```powershell
npm install
```

Nên đặt repository ngoài OneDrive hoặc thư mục đang được đồng bộ. OneDrive có
thể khóa file trong `.next` và gây lỗi `EPERM`.

### 2. Tạo file môi trường

```powershell
Copy-Item .env.example .env.local
```

Điền các giá trị cần thiết vào `.env.local`. Không commit file này.

### 3. Chuẩn bị Supabase PostgreSQL

1. Tạo backup và thử restore.
2. Áp dụng migrations trong `supabase/migrations` theo thứ tự tên file.
3. Thiết lập runtime login giới hạn theo
   [supabase-setup.md](docs/supabase-setup.md).
4. Chạy:

```powershell
npm run setup:secure-runtime
```

Script có thể tạo `supabase/runtime-login-bootstrap.sql`. File này đã được
gitignore và phải chạy trong Supabase SQL Editor của đúng project.

Không sử dụng URL của role `postgres` hoặc database owner làm `DATABASE_URL`
runtime.

### 4. Tạo admin

```powershell
npm run admin:create
```

Hoàn tất đăng ký TOTP bằng ứng dụng Authenticator. Không lưu QR hoặc TOTP secret
trong Git, ảnh chụp màn hình hoặc log.

### 5. Chạy development

```powershell
npm run dev
```

Mặc định:

```text
http://localhost:3000
```

Dev script sử dụng webpack để tránh lỗi native SWC/Turbopack trên một số máy
Windows. Script cũng khởi động local fulfillment worker và warm các route thường
dùng.

Để đổi port:

```powershell
npm run dev -- --port 3001
```

## Biến môi trường

File mẫu đầy đủ nằm tại [.env.example](.env.example).

### Database và ứng dụng

| Biến | Công dụng | Public |
| --- | --- | --- |
| `DATABASE_URL` | Pooler URL dùng runtime login giới hạn | Không |
| `DATABASE_POOL_SIZE` | Kích thước connection pool | Không |
| `SHOP_PRICE_MARKUP_VND` | Mức cộng giá mặc định | Không |
| `NEXT_PUBLIC_APP_URL` | URL công khai của website | Có |
| `JWT_SECRET` | Ký session/token nội bộ | Không |
| `DELIVERY_ENCRYPTION_KEY_V1` | Mã hóa nội dung giao hàng | Không |

### Thanh toán và vận hành

| Biến | Công dụng |
| --- | --- |
| `PAYMENT_PROVIDER` | Nhà cung cấp thanh toán, hiện là `PAYOS` |
| `PAYOS_CLIENT_ID` | payOS client ID |
| `PAYOS_API_KEY` | payOS server API key |
| `PAYOS_CHECKSUM_KEY` | Xác minh chữ ký webhook |
| `CRON_SECRET` | Bearer token cho cron fulfillment |
| `ADMIN_ACTION_SECRET` | Secret khẩn cấp server-to-server, không dùng ở browser |
| `PROVIDER_FULFILLMENT_ENABLED` | Công tắc giao hàng tự động toàn hệ thống |
| `PROVIDER_FULFILLMENT_ALLOWED_CODES` | Allowlist mã kho được phép mua tự động |

Chỉ `NEXT_PUBLIC_APP_URL` được phép có prefix `NEXT_PUBLIC_`.

### Nguồn hàng

Các adapter hiện có:

- `MANUAL` / Kho của tôi
- `SUMISTORE`
- `HATDE`
- `CANBOSO`
- `GPT_GIA_RE`
- `HIT_MEOW`
- `BLACKHATWORLD`

Mỗi API key phải nằm trong biến server-only tương ứng. Chỉ cấu hình kho đang
thực sự sử dụng. Kho có endpoint HTTP, contract chưa xác minh hoặc không hỗ trợ
đối soát phải giữ ở trạng thái tắt.

## Đồng bộ và kiểm tra giá kho

```powershell
npm run sync:canboso
npm run sync:sunnycapcut
```

Bảo Thắng/CANBOSO và Sunnycapcut/SUNNYCAPCUT dùng hai khóa riêng. Xem `docs/sunnycapcut-api.md` và `docs/disconnected-provider-apis.md` về 7 nguồn API đã ngắt.

Kiểm tra chênh lệch giá:

```powershell
npm run audit:provider-prices
```

Đồng bộ phải giữ nguyên trạng thái ẩn/hiện do admin thiết lập. Không dùng script
seed hoặc migration để bật lại hàng loạt sản phẩm đã ẩn.

## Luồng đơn hàng

```text
CHO_THANH_TOAN
  |
  | payOS webhook hợp lệ + đúng số tiền
  v
DA_THANH_TOAN
  |
  +--> fulfillment job --> Provider API --> DA_GIAO_HANG
  |
  +--> cần admin / thiếu điều kiện --> CHO_XU_LY_THU_CONG
  |
  +--> lỗi cần kiểm tra --> LOI_API
```

Các trạng thái quản trị:

- `CHO_THANH_TOAN`: chưa ghi nhận thanh toán.
- `DA_THANH_TOAN`: đã nhận tiền, sẵn sàng xử lý.
- `DANG_XU_LY`: admin đang xử lý.
- `DANG_GOI_API`: worker đang gọi API kho.
- `CHO_XU_LY_THU_CONG`: admin phải giao hàng.
- `LOI_API`: cần kiểm tra hoặc thử lại có kiểm soát.
- `DA_GIAO_HANG`: đã giao nội dung cho khách.
- `DA_HUY`: hủy đơn chưa thanh toán.
- `DA_HOAN_TIEN`: đã hoàn tiền.

Doanh thu chỉ tính đơn `DA_GIAO_HANG` và không có trạng thái thanh toán
`REFUNDED`.

## Thanh toán payOS

Webhook production:

```text
https://your-domain/api/webhooks/payment/payos
```

Quy tắc:

- Return URL không xác nhận thanh toán.
- Webhook phải được SDK payOS xác minh trước khi cập nhật database.
- Webhook trùng không được tạo thêm fulfillment job.
- Sai số tiền không được mua hàng từ kho.
- Webhook chỉ ghi nhận thanh toán và tạo job; không gọi API kho trực tiếp.

Hướng dẫn chi tiết: [payos-setup.md](docs/payos-setup.md).

## Fulfillment

Cron endpoint:

```text
POST /api/cron/process-fulfillment-jobs
Authorization: Bearer <CRON_SECRET>
```

Các chốt an toàn:

- Mỗi order chỉ có một job active/success phù hợp.
- Không gọi kho nếu đơn chưa thanh toán.
- Không gọi lại kho khi đơn đã giao.
- Job dùng idempotency key và lock.
- Kết quả không chắc chắn chuyển sang trạng thái cần đối soát; không retry vô
  hạn.
- Khi ví kho thiếu hoặc provider chưa sẵn sàng, đơn chuyển sang admin xử lý thay
  vì mua mù.

Giữ mặc định:

```env
PROVIDER_FULFILLMENT_ENABLED=false
```

Chỉ bật sau bài test end-to-end giá trị nhỏ với đúng một payment event, một job,
một lần gọi kho và một delivery đã mã hóa.

## Cảnh báo chủ động cho admin

Worker phát hiện và gửi bốn nhóm sự cố: đơn cần xử lý, giao hàng thất bại hoặc
không rõ kết quả, thanh toán đến sau khi đơn hết hạn và sản phẩm sắp hết kho.
Telegram và email hoạt động độc lập; cùng một sự cố được gom bằng khóa chống lặp
trước khi xếp hàng gửi.

```text
POST /api/cron/admin-alerts
Authorization: Bearer <CRON_SECRET>
```

Nên gọi endpoint mỗi phút. Worker fulfillment và webhook payOS cũng kích hoạt
một lượt cảnh báo ngay sau các thay đổi quan trọng. Cấu hình tối thiểu một kênh:

```env
ADMIN_ALERTS_ENABLED=true
ADMIN_LOW_STOCK_THRESHOLD=3

# Telegram riêng của admin
ADMIN_ALERT_TELEGRAM_CHAT_ID=

# Email qua Resend
ADMIN_ALERT_EMAIL_TO=
ADMIN_ALERT_EMAIL_FROM=Shop Alerts <alerts@example.com>
RESEND_API_KEY=
```

Không dùng `TELEGRAM_CHANNEL_ID` làm nơi nhận cảnh báo vận hành vì đó có thể là
kênh công khai dành cho khách hàng.

## Routes quan trọng

### Customer

| Route | Chức năng |
| --- | --- |
| `/` và `/products` | Catalogue |
| `/product/[slug]` | Chi tiết sản phẩm |
| `/checkout/[slug]` | Xác nhận thông tin đặt hàng |
| `/order/[code]/payment` | Thanh toán QR |
| `/order/[code]` | Theo dõi và nhận hàng |
| `/login`, `/register` | Tài khoản khách |
| `/account` | Lịch sử đơn |

### Admin

| Route | Chức năng |
| --- | --- |
| `/admin` | Dashboard |
| `/admin/orders` | Quản lý đơn |
| `/admin/products` | Quản lý catalogue |
| `/admin/revenue` | Doanh thu, vốn và lợi nhuận |
| `/admin/payments` | Payment events |
| `/admin/fulfillment-jobs` | Tiến trình giao hàng |
| `/admin/providers` | Nguồn hàng/API |
| `/admin/balances` | Số dư kho |
| `/admin/users` | Phê duyệt khách hàng |

## Kiểm tra chất lượng

```powershell
npm run typecheck
npm run lint
npm run test
npm run test:security
npm run security:scan
npm run build
```

Chạy toàn bộ security gate:

```powershell
npm run verify:security
```

`verify:security` không thay thế backup/restore, kiểm tra grants, MFA, webhook
thật và bài test thanh toán giá trị nhỏ.

## Checklist trước production

1. Rotate toàn bộ secret từng xuất hiện trong chat, log, ảnh hoặc ticket.
2. Backup database và restore thử sang project cô lập.
3. Áp dụng đủ migrations và kiểm tra row count.
4. Dùng `botacc_runtime_login`, không dùng owner role.
5. Tắt Supabase Data API hoặc không expose application schema.
6. Xác minh `anon` và `authenticated` không truy cập schema `private`.
7. Bật admin MFA và thử re-auth cho thao tác nhạy cảm.
8. Cấu hình HTTPS webhook payOS chính xác.
9. Cấu hình cron bằng `CRON_SECRET`.
10. Thực hiện một thanh toán thật giá trị nhỏ và đối soát toàn bộ luồng.
11. Thiết lập alert cho payment mismatch, webhook fail, job `UNKNOWN`, API lỗi
    và số dư thấp.
12. Chỉ sau đó mới bật từng provider trong allowlist.

Checklist chính thức:
[production-security-checklist.md](docs/production-security-checklist.md).

## Quy tắc bảo mật repository

Không commit:

- `.env.local` hoặc bất kỳ `.env` chứa secret.
- API key, payOS key, JWT secret, TOTP secret.
- Database owner URL.
- `supabase/runtime-login-bootstrap.sql`.
- Nội dung giao hàng hoặc dữ liệu khách hàng.
- Log, backup, private key hoặc credential export.

Repository đã ignore các nhóm file nhạy cảm phổ biến, nhưng vẫn phải chạy:

```powershell
npm run security:scan
```

trước mỗi lần push.

## Tài liệu liên quan

- [Thiết lập Supabase runtime](docs/supabase-setup.md)
- [Thiết lập payOS](docs/payos-setup.md)
- [Security checklist](docs/security-checklist.md)
- [Production security checklist](docs/production-security-checklist.md)
- [Envelope material assets](docs/envelope-material-assets-checklist.md)
