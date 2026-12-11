"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { InlineLoader } from "@/components/loading/InlineLoader";
import styles from "@/components/shop/storefront/service-postcards.module.css";
import type { PaymentSettings } from "@/types";

/** Order lookup as a perforated paper slip, and shop contact as a stamped postcard. */
export function ServicePostcards({ support }: { support: PaymentSettings }) {
  const router = useRouter();
  const [isLookingUp, startLookup] = useTransition();
  const [orderCode, setOrderCode] = useState("");

  const supportHref = support.support_zalo_url || support.support_zalo_qr_image;
  const supportPhone = support.support_zalo_phone?.trim() || "";
  const phoneDigits = supportPhone.replace(/\D/g, "");
  const contactHref = supportHref || (phoneDigits ? `https://zalo.me/${phoneDigits}` : null);

  function lookupOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = orderCode.trim();
    if (normalizedCode) {
      startLookup(() => router.push(`/order/${encodeURIComponent(normalizedCode)}`));
    }
  }

  return (
    <section aria-label="Tra đơn và hỗ trợ" className={styles.band}>
      <div className={`customerContainer ${styles.grid}`}>
        {/* ---- Lookup slip ---- */}
        <div className={`${styles.paper} ${styles.slip}`} id="lookup">
          <div className={styles.slipHead}>
            <span className={styles.kicker}>Phiếu tra cứu</span>
            <span className={styles.serial}>Nº 01</span>
          </div>
          <h2 className={styles.title}>Tra đơn hàng</h2>
          <p className={styles.note}>Điền mã đơn để xem tiến độ, thanh toán và tài khoản đã giao.</p>
          <form aria-busy={isLookingUp} className={styles.lookupForm} onSubmit={lookupOrder}>
            <label className={styles.field}>
              <span>Mã đơn</span>
              <input
                aria-label="Mã đơn hàng"
                autoComplete="off"
                onChange={(event) => setOrderCode(event.target.value)}
                placeholder="DH…"
                required
                value={orderCode}
              />
            </label>
            <button className={styles.inkButton} disabled={isLookingUp} type="submit">
              {isLookingUp ? <InlineLoader label="Đang tra cứu đơn hàng" /> : null}
              {isLookingUp ? "Đang tra cứu..." : "Tra cứu"}
              {!isLookingUp ? <ArrowRight aria-hidden="true" size={15} /> : null}
            </button>
          </form>
        </div>

        {/* ---- Contact postcard ---- */}
        <div className={`${styles.paper} ${styles.postcard}`} id="support">
          <div className={styles.message}>
            <span className={styles.kicker}>Bưu thiếp hỗ trợ</span>
            <h2 className={styles.title}>Hỗ trợ từ shop</h2>
            <p className={styles.handwriting}>
              Cần kích hoạt, đổi mật khẩu hay bảo hành? Nhắn shop kèm mã đơn, shop phản hồi sớm nhất có thể.
            </p>
          </div>
          <div className={styles.address}>
            <div aria-hidden="true" className={styles.stamp}>
              <div className={styles.stampPaper}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" src="/brand/acc-re-logo.png" />
              </div>
            </div>
            <svg aria-hidden="true" className={styles.postmark} viewBox="0 0 120 60">
              <circle cx="30" cy="30" fill="none" r="24" stroke="currentColor" strokeWidth="1.4" />
              <text fill="currentColor" fontSize="9" textAnchor="middle" x="30" y="33">ZALO</text>
              <path d="M58 18c10-5 20 5 30 0s20 5 30 0M58 30c10-5 20 5 30 0s20 5 30 0M58 42c10-5 20 5 30 0s20 5 30 0" fill="none" stroke="currentColor" strokeWidth="1.3" />
            </svg>
            <dl className={styles.lines}>
              <div><dt>Gửi</dt><dd>{support.support_zalo_name || "Admin hỗ trợ"}</dd></div>
              <div><dt>Zalo</dt><dd>{supportPhone || "Đang cập nhật"}</dd></div>
            </dl>
            {contactHref ? (
              <a className={styles.inkButton} href={contactHref} rel="noopener noreferrer" target="_blank">
                Nhắn Zalo <ArrowRight aria-hidden="true" size={15} />
              </a>
            ) : (
              <span className={styles.pending}>Đang cập nhật liên hệ</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
