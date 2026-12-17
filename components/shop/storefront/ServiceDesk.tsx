"use client";

import { ArrowRight, BookOpen, MessageCircle, Package } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { StoreFooter } from "@/components/shop/storefront/StoreFooter";
import styles from "@/components/shop/storefront/service-desk.module.css";
import { VintageHeader, type HeaderCustomer } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import type { PaymentSettings } from "@/types";

export function zaloHref(support: PaymentSettings) {
  const phoneDigits = (support.support_zalo_phone ?? "").replace(/\D/g, "");
  return support.support_zalo_url || support.support_zalo_qr_image || (phoneDigits ? `https://zalo.me/${phoneDigits}` : null);
}

function LookupCard({ customer, zalo }: { customer: HeaderCustomer | null; zalo: string | null }) {
  const router = useRouter();
  const [isLookingUp, startLookup] = useTransition();
  const [orderCode, setOrderCode] = useState("");

  function lookupOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = orderCode.trim();
    if (code) startLookup(() => router.push(`/order/${encodeURIComponent(code)}`));
  }

  return (
    <>
      <h1 className={styles.title}>Tra đơn hàng</h1>
      <p className={styles.lede}>Nhập mã đơn để xem tài khoản đã giao.</p>
      <form aria-busy={isLookingUp} className={styles.lookup} onSubmit={lookupOrder}>
        <input
          aria-label="Mã đơn hàng"
          autoComplete="off"
          autoFocus
          onChange={(event) => setOrderCode(event.target.value)}
          placeholder="Nhập mã đơn"
          required
          value={orderCode}
        />
        <button className={styles.primary} disabled={isLookingUp} type="submit">
          {isLookingUp ? "Đang tra…" : "Tra cứu"} <ArrowRight aria-hidden="true" size={16} />
        </button>
      </form>
      <div className={styles.links}>
        {customer ? (
          <Link href="/account"><Package aria-hidden="true" size={15} /> Đơn của tôi</Link>
        ) : null}
        {zalo ? (
          <a href={zalo} rel="noopener noreferrer" target="_blank"><MessageCircle aria-hidden="true" size={15} /> Quên mã đơn</a>
        ) : null}
      </div>
    </>
  );
}

function SupportCard({ zalo }: { zalo: string | null }) {
  return (
    <>
      <h1 className={styles.title}>Hỗ trợ</h1>
      <p className={styles.lede}>Nhắn Zalo kèm mã đơn, shop phản hồi ngay.</p>
      {zalo ? (
        <a className={`${styles.primary} ${styles.wide}`} href={zalo} rel="noopener noreferrer" target="_blank">
          <MessageCircle aria-hidden="true" size={17} /> Nhắn Zalo
        </a>
      ) : null}
      <div className={styles.links}>
        <Link href="/order"><Package aria-hidden="true" size={15} /> Tra đơn</Link>
        <Link href="/huong-dan"><BookOpen aria-hidden="true" size={15} /> Hướng dẫn &amp; chính sách</Link>
      </div>
    </>
  );
}

/** "Tra đơn" and "Hỗ trợ" pages: one paper card on the desk, title, one line and the action. */
export function ServiceDesk({
  customer,
  mode,
  support,
}: {
  customer: HeaderCustomer | null;
  mode: "lookup" | "support";
  support: PaymentSettings;
}) {
  const zalo = zaloHref(support);

  return (
    <VintageShell header={<VintageHeader customer={customer} initialSection={mode} />}>
      <main className={`customerContainer ${styles.page}`}>
        <section className={styles.card}>
          <span aria-hidden="true" className={styles.stamp}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" src="/brand/acc-re-logo.png" />
          </span>
          {mode === "lookup" ? <LookupCard customer={customer} zalo={zalo} /> : <SupportCard zalo={zalo} />}
        </section>
      </main>
      <StoreFooter support={support} />
    </VintageShell>
  );
}
