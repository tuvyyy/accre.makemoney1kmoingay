import Link from "next/link";
import { Clock } from "lucide-react";
import { AccReMark } from "@/components/brand/AccReLogo";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import loginStyles from "@/components/shop/login-screen.module.css";

export function OtpMaintenance() {
  return (
    <main className={loginStyles.authViewport}>
      <VintageFrame className={loginStyles.authFrame} />
      <div className={loginStyles.authWindow}>
        <header className={loginStyles.authHeader}>
          <div className={loginStyles.authHeaderInner}>
            <Link className={loginStyles.brand} href="/">
              <AccReMark className={loginStyles.brandLogo} />
              <span>acc re</span>
            </Link>
            <nav aria-label="Điều hướng" className={loginStyles.authNav}>
              <Link className={loginStyles.navLink} href="/#products">
                Sản phẩm
              </Link>
            </nav>
          </div>
        </header>

        <div className="flex h-full w-full items-center justify-center p-4">
          <section
            className={loginStyles.authFormPanel}
            style={{ maxWidth: 500, textAlign: "center", margin: "auto" }}
          >
            <p className={loginStyles.eyebrow}>Hệ thống xác thực</p>
            <div className="mx-auto my-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-[rgba(184,149,91,0.52)] bg-[rgba(41,32,23,0.85)] text-[var(--gold-light)] shadow-inner">
              <Clock aria-hidden="true" className="h-8 w-8" />
            </div>
            <h1 className={loginStyles.formHeading} style={{ fontSize: "clamp(2rem, 5vw, 2.8rem)" }}>
              Hệ thống đang bảo trì
            </h1>
            <p className={loginStyles.formHelper} style={{ marginTop: 14 }}>
              Shop đang nâng cấp trang lấy OTP. Bạn vui lòng quay lại sau nhé.
            </p>
            <a
              href="https://zalo.me/0368878419"
              target="_blank"
              rel="noopener noreferrer"
              className={loginStyles.submitButton}
              style={{
                marginTop: 28,
                textDecoration: "none",
                justifyContent: "center",
                display: "inline-flex",
                width: "auto",
                minWidth: 220,
              }}
            >
              Liên hệ shop qua Zalo
            </a>
          </section>
        </div>
      </div>
    </main>
  );
}

export function OtpPreviewBanner() {
  return (
    <p
      role="status"
      className="mb-4 rounded-lg border border-[rgba(184,149,91,0.45)] bg-[rgba(184,149,91,0.12)] px-4 py-2.5 text-center font-mono text-xs tracking-wide text-[var(--gold-light)]"
    >
      Bảo trì đang bật. Bạn được vào kiểm tra bằng phiên admin; khách vẫn thấy thông báo bảo trì.
    </p>
  );
}
