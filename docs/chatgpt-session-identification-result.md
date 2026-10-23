# Kết quả kiểm tra phiên ChatGPT ngày 23/10/2026

Trạng thái lịch sử: **chưa xác minh nhận diện tự động khách ↔ phiên ChatGPT**.

Yêu cầu sau đó được chủ shop làm rõ: tự ghi thông tin đăng nhập web/thiết bị và các lần lấy OTP; chủ shop tự đối chiếu rồi thu hồi phiên ChatGPT. Phần quản lý khách, gói và nhật ký theo phạm vi này đã được xây riêng để thử local; xem [hướng dẫn portal](otp-customer-portal.md). Kết quả dưới đây chỉ nói về bài thử mã phiên ChatGPT trước đó, không phải điều kiện chặn luồng nhật ký web mới.

## Phạm vi thực tế

Chủ shop cho biết mọi acc đều có khách. Chuyển sang chỉ đọc trên cửa sổ OWNER đã được người dùng đăng nhập, không mở thêm A/B và không thực hiện thao tác thu hồi.

Đã mở giao diện Settings → Security and login → Active sessions. Trang Security hiển thị 13 phiên.
Danh sách cho thấy các loại thiết bị/ứng dụng, hệ điều hành, mốc thời gian, khu vực, nhãn Current session và Trusted device trên một số dòng, cùng nút Log out cho các dòng có thể thu hồi.

Không đưa thông tin khách, tên tài khoản, địa chỉ, thời gian từng phiên hoặc mã nhận dạng vào tài liệu này. Múi giờ của thời gian trên giao diện chưa được xác minh.

## Những gì chưa được chứng minh

- Giao diện quan sát được chưa cung cấp liên kết đến mã khách của shop.
- Bộ quan sát phản hồi của lab chưa thu được bộ mã phiên để đối chiếu. Lệnh `compare` trả `INCONCLUSIVE / MISSING_OBSERVATIONS`.
- Điều này có thể do bộ lọc endpoint/cấu trúc phản hồi của helper chưa phù hợp; không phải bằng chứng ChatGPT không có mã phiên nội bộ.
- Chưa có thử nghiệm trên hai thiết bị khách thật, chưa có cơ chế ràng buộc bằng chứng với khách đã xác thực, chưa thử thu hồi hoặc kiểm tra ảnh hưởng đến phiên khác.

## Kết luận

Xem danh sách phiên và thiết bị trên tài khoản đang có khách là khả thi. Chưa có đủ bằng chứng cho yêu cầu tự nhận diện khách chính xác để thu hồi riêng từng người. Không dùng kết quả này để cho phép thu hồi theo suy đoán hoặc tuyên bố đạt 100%.

Không thay đổi phiên/thiết lập bảo mật, không gửi tin nhắn trong ChatGPT, không thay đổi database/shop hoặc deployment trong lượt kiểm tra này. Giữ cửa sổ OWNER đang đăng nhập cho chủ shop; đóng cửa sổ trình duyệt không tương đương thu hồi phiên trên máy chủ.
