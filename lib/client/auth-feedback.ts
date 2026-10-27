export function authFeedback(message: string) {
  if (/Invalid request origin|Cross-origin request blocked/i.test(message)) {
    return {
      title: "Không xác nhận được địa chỉ truy cập",
      message: "Yêu cầu chưa được xử lý. Vui lòng mở lại trang từ đúng địa chỉ website rồi thử lại.",
      login: false,
    };
  }
  if (/đã được đăng ký|đã tồn tại|already (?:registered|exists)/i.test(message)) {
    return {
      title: "Thông tin đã được đăng ký",
      message: "Số điện thoại hoặc email này đã có tài khoản. Bạn có thể đăng nhập hoặc liên hệ shop nếu cần hỗ trợ.",
      login: true,
    };
  }
  if (/Could not initialize request protection|csrf/i.test(message)) {
    return { title: "Phiên thao tác cần được làm mới", message: "Vui lòng tải lại trang rồi thử lại. Thông tin đăng ký chưa được gửi.", login: false };
  }
  if (/Failed to fetch|NetworkError|Lỗi kết nối|fetch failed/i.test(message)) {
    return { title: "Kết nối bị gián đoạn", message: "Kiểm tra kết nối mạng rồi thử lại. Thông tin bạn vừa nhập vẫn được giữ nguyên.", login: false };
  }
  return {
    title: /mật khẩu xác nhận/i.test(message) ? "Kiểm tra lại mật khẩu" : "Chưa thể hoàn tất",
    message: message || "Hệ thống chưa xử lý được yêu cầu. Vui lòng thử lại sau.",
    login: false,
  };
}
