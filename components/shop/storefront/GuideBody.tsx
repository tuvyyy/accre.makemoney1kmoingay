import Link from "next/link";
import { StoreFooter } from "@/components/shop/storefront/StoreFooter";
import styles from "@/components/shop/storefront/guide.module.css";
import { VintageHeader, type HeaderCustomer } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import type { PaymentSettings } from "@/types";

// Draft copy for the shop owner to review. Keep each section short and concrete.
const SECTIONS = [
  {
    id: "mua-hang",
    kicker: "Bước 1 – 4",
    title: "Hướng dẫn mua hàng",
    steps: [
      "Chọn gói ở trang chủ, mở thư sản phẩm để xem mô tả, thời hạn và bảo hành.",
      "Bấm “Mua ngay”, điền tên và email nhận hàng, thêm mã giảm giá nếu có.",
      "Bấm “Xác nhận và tạo mã QR”, rồi quét mã bằng app ngân hàng để thanh toán.",
      "Tài khoản được giao trong trang đơn hàng. Lưu lại mã đơn để tra cứu khi cần.",
    ],
  },
  {
    id: "thanh-toan",
    kicker: "Thanh toán",
    title: "Thanh toán & giao hàng",
    paragraphs: [
      "Shop nhận thanh toán bằng mã VietQR và chuyển khoản ngân hàng. Đơn được ghi nhận tự động khi tiền về, bạn không cần gửi ảnh chuyển khoản.",
      "Gói ghi “Giao tự động” được giao ngay sau khi thanh toán. Gói ghi “Shop giao” do shop xử lý thủ công và giao sớm nhất có thể.",
      "Nếu đã thanh toán mà đơn chưa cập nhật sau vài phút, hãy nhắn shop qua Zalo kèm mã đơn.",
    ],
  },
  {
    id: "bao-hanh",
    kicker: "Bảo hành",
    title: "Chính sách bảo hành",
    paragraphs: [
      "Thời hạn và phạm vi bảo hành của mỗi gói được ghi trong thư sản phẩm, mục “Bảo hành”.",
      "Khi tài khoản gặp lỗi trong thời hạn bảo hành, nhắn shop qua Zalo kèm mã đơn, mô tả lỗi và ảnh chụp màn hình. Shop sẽ kiểm tra và đổi hoặc khắc phục theo chính sách của gói.",
      "Bảo hành có thể không áp dụng nếu tài khoản bị thay đổi thông tin, chia sẻ trái phép hoặc vi phạm điều khoản của nhà cung cấp dịch vụ.",
    ],
  },
  {
    id: "dieu-khoan",
    kicker: "Điều khoản",
    title: "Điều khoản sử dụng",
    paragraphs: [
      "Khi đặt hàng, bạn đồng ý sử dụng tài khoản đúng mục đích cá nhân và tuân thủ điều khoản của nhà cung cấp dịch vụ.",
      "Thông tin bạn cung cấp (tên, email, số điện thoại) chỉ dùng để giao hàng, hỗ trợ và gửi mã xác thực.",
      "Shop có thể cập nhật giá, gói và chính sách. Nội dung đang áp dụng là nội dung hiển thị tại thời điểm bạn đặt hàng.",
    ],
  },
] as const;

export function GuideBody({
  customer,
  support,
}: {
  customer: HeaderCustomer | null;
  support: PaymentSettings;
}) {
  return (
    <VintageShell header={<VintageHeader customer={customer} />}>
      <main className={`customerContainer ${styles.page}`}>
        <header className={styles.hero}>
          <p className={styles.eyebrow}>Sổ tay khách hàng</p>
          <h1>Hướng dẫn &amp; chính sách</h1>
          <nav aria-label="Mục lục" className={styles.toc}>
            {SECTIONS.map((section) => (
              <a href={`#${section.id}`} key={section.id}>{section.title}</a>
            ))}
          </nav>
        </header>

        <div className={styles.sheets}>
          {SECTIONS.map((section) => (
            <section aria-labelledby={`${section.id}-title`} className={styles.sheet} id={section.id} key={section.id}>
              <span className={styles.kicker}>{section.kicker}</span>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              {"steps" in section ? (
                <ol className={styles.steps}>
                  {section.steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
              ) : (
                section.paragraphs.map((text) => <p key={text}>{text}</p>)
              )}
            </section>
          ))}
        </div>

        <p className={styles.back}><Link href="/">← Về trang sản phẩm</Link></p>
      </main>
      <StoreFooter support={support} />
    </VintageShell>
  );
}
