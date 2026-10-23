# Thử nhận diện khách ↔ phiên ChatGPT trước khi nâng cấp

Trạng thái: **chưa kiểm chứng trên acc thật; chưa có tính năng nhận diện khách tự động để triển khai**.
Mục tiêu là phát hiện điểm không khả thi trước khi sửa luồng OTP, không phải chứng minh sẵn rằng giải pháp đã đạt 100%.

## Chạy riêng trên máy

Dùng một acc thử do bạn quản lý, không có khách đang sử dụng. Chạy từ thư mục dự án:

```powershell
node scripts/chatgpt-session-lab.mjs
```

Không chạy `npm run dev` để làm bài thử này: lệnh dev của shop còn khởi động các tác vụ nền khác.
Helper không nạp `.env.local`, không dùng database/shop/Telegram/thanh toán và không thay đổi deployment.
Chỉ dùng Playwright đã có trong dự án. Windows dùng Edge; trên hệ điều hành khác cần Chromium của Playwright.

Helper mở ba cửa sổ có cookie độc lập: OWNER (bạn quản lý), A và B (hai khách giả lập).
Bạn tự đăng nhập cùng một acc thử trong các cửa sổ. Không nhập thông tin đăng nhập vào terminal/chat.
Không xuất cookie, access token, HAR, trace hoặc ảnh chụp nội dung tài khoản.
Kết thúc helper sẽ đóng các cửa sổ thử; đây không phải thao tác thu hồi phiên trên máy chủ OpenAI.

## Các bước

1. Gõ `TEST` để mở OWNER, rồi bấm Mở ChatGPT. Tự đăng nhập và ghi `mark owner` ở terminal.
2. Gõ `a`, tự đăng nhập trong cửa sổ A rồi ghi `mark a`. Làm tương tự với `b`/`mark b`.
3. Trong OWNER, A, B, tự mở Settings → Security → Active sessions. Sau khi cả ba đăng nhập, mở lại danh sách trong cả ba cửa sổ để dữ liệu cùng thời điểm.
4. Gõ `compare`. Helper chỉ quan sát thụ động phản hồi JSON thuộc đường dẫn phiên của giao diện ChatGPT; không gọi endpoint riêng hay thao tác đăng xuất.
5. Nếu đọc được các mã ứng viên khác nhau cho phiên hiện tại và cả ba danh sách trùng nhau, kết quả là `CANDIDATE_ONLY`. Mã được băm với khóa ngẫu nhiên riêng cho lần thử; không lưu giá trị gốc.
6. `INCONCLUSIVE` nghĩa là dữ liệu chưa đủ. Có thể do giao diện không cung cấp mã/không có cờ phiên hiện tại, cấu trúc phản hồi khác, danh sách chưa đồng bộ hoặc helper chưa nhận diện được. Không được coi là đã xác định khách hoặc kết luận tính năng chắc chắn không tồn tại.
7. **Chỉ khi tự xác định chắc dòng thử cần thu hồi**, bạn chọn Log out riêng dòng đó trong ChatGPT. Không dùng Log out all, không chọn dòng còn mơ hồ. Helper không tự chọn dòng hay bấm thu hồi.
8. Kiểm tra lại cửa sổ mục tiêu và cửa sổ còn lại trên ChatGPT. Một tab cũ còn hiển thị không chứng minh phiên vẫn hợp lệ; kiểm tra thao tác mới cần đăng nhập. Ghi kết quả qua lệnh `result`, kể cả khi chưa rõ.
9. Gõ `save` hoặc `quit`. Báo cáo lưu trong `.secrets/chatgpt-session-lab/` (được gitignore); mốc thời gian là ISO UTC, có ngày giờ và múi giờ rõ ràng.

Nếu gặp CAPTCHA/xác minh/HTTP 403, dừng hoặc tự hoàn tất xác minh theo giao diện. Không có cơ chế vượt chặn.

## Tiêu chí bắt buộc trước khi đưa vào web khách

Thu hồi đúng A một lần chỉ chứng minh thao tác thủ công trong bài thử. Muốn tự nhận diện thực tế còn phải đạt:

- Có mã phiên ChatGPT riêng, xác định chính xác ý nghĩa và cách liên kết với dòng có thể thu hồi; không dùng mã tài khoản, fingerprint, IP, thời điểm OTP hoặc tên trình duyệt để thay thế.
- Có phương án lấy bằng chứng phiên hiện tại từ **thiết bị khách thật** rồi gắn với tài khoản shop đã xác thực. Lab biết A/B vì tự tạo cửa sổ; web shop không tự có quyền đọc dữ liệu ở `chatgpt.com`. Nếu cần extension/agent trên thiết bị khách thì phải nói rõ, xây và kiểm chứng riêng trước.
- Xác minh nguồn bằng chứng và ràng buộc với khách; không tin một mã phiên tùy ý do trình duyệt gửi lên.
- Nhận diện vẫn đúng khi A/B cùng mạng, cùng loại trình duyệt, đăng nhập gần nhau, đảo thứ tự đăng nhập, thêm máy, đăng xuất/đăng nhập lại, cookie thay đổi và phiên được làm mới.
- Bạn thu hồi A, A mất quyền truy cập và B vẫn dùng được; thử tiếp chiều ngược lại trên acc thử. Có xác minh kết quả, không chỉ dựa vào nút bấm hay danh sách biến mất.
- Phiên không xác minh/định danh mơ hồ được giữ ở trạng thái chưa xác định, không tự gắn với khách.
- Có cách xử lý khi giao diện/API thay đổi, dữ liệu thiếu hoặc mã phiên đổi. Thử nghiệm thành công không bảo đảm hợp đồng API không được công bố sẽ ổn định mãi.

Helper chưa thực hiện phần ràng buộc trên thiết bị khách thật. Vì vậy báo cáo luôn ghi `productionCustomerBinding: NOT_IMPLEMENTED` và chặn kết luận đủ điều kiện triển khai. Không đổi cờ này chỉ vì thao tác thu hồi A/B thành công.

## Khi tất cả acc đều đang có khách

Chỉ kiểm tra chỉ đọc trên một phiên đã đăng nhập sẵn và do chủ shop chọn:

1. Giữ nguyên các phiên của khách. Không mở thêm A/B, không đổi mật khẩu/2FA và không thử Log out/Log out all.
2. Mở Settings → Security and login → Active sessions của phiên hiện tại.
3. Ghi nhận loại dữ liệu có hiển thị và có đánh dấu Current session hay không. Không dùng tên máy, khu vực, thứ tự dòng hay thời gian để tự gán khách.
4. Helper đang chạy có thể lưu kết quả qua `save`. Nếu không thu được mã phiên thì chỉ kết luận helper chưa đọc được, không kết luận dịch vụ không có mã phiên.
5. Hoãn toàn bộ bài thử thu hồi đến khi có acc/phiên thử riêng được chủ shop xác định. Kiểm tra chỉ đọc không chứng minh thu hồi A giữ nguyên B.

Không chạy lại helper chỉ để quan sát một acc đang mở ở trình duyệt khác: helper sẽ tạo một hồ sơ trình duyệt mới. Không sao chép cookie/token từ phiên đang có khách.

Lượt kiểm tra chỉ đọc ngày 23/10/2026 được ghi tại [kết quả kiểm tra](chatgpt-session-identification-result.md).

## Sau khi đạt tiêu chí nhận diện

Mới tiếp tục phần đăng ký/chờ duyệt hoặc admin tạo khách bằng SĐT; cấp acc theo hạn; ghi nhớ đăng nhập; kiểm tra quyền ở mỗi yêu cầu OTP. Bản thử có database và tác vụ nền riêng. Chỉ đưa lên production khi chủ shop chủ động phát hành.

## Nguồn và phạm vi

- [Playwright: Browser contexts](https://playwright.dev/docs/browser-contexts): hồ sơ/cookie độc lập dùng làm đối chứng A/B.
- [OpenAI: Sign in with ChatGPT](https://developers.openai.com/siwc/quickstart): định danh đăng nhập app tạo phiên riêng cho app; không được đánh đồng với nhận diện các phiên website ChatGPT của một tài khoản dùng chung.
- [OpenAI: Active sessions](https://help.openai.com/en/articles/20001257-managing-active-sessions-in-chatgpt): giao diện kiểm tra/thu hồi phiên; việc quan sát cấu trúc JSON trong lab là thực nghiệm, không phải API công khai được bảo đảm.
