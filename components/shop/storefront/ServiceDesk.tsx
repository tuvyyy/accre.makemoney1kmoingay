"use client";

import { ArrowRight, BookOpen, MessageCircle, Package, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { FacebookIcon } from "@/components/shop/storefront/FacebookIcon";
import { supportContactHref } from "@/components/shop/storefront/StoreFooter";
import styles from "@/components/shop/storefront/service-desk.module.css";
import { VintageHeader, type HeaderCustomer } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import { SHOP_FACEBOOK_URL, SHOP_ZALO_GROUP_URL } from "@/lib/shop-contacts";
import type { PaymentSettings } from "@/types";

function LookupCard({ customer, zalo }: { customer: HeaderCustomer | null; zalo: string }) {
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
        <a href={zalo} rel="noopener noreferrer" target="_blank"><MessageCircle aria-hidden="true" size={15} /> Quên mã đơn</a>
      </div>
    </>
  );
}

function SupportCard({ zalo }: { zalo: string }) {
  return (
    <>
      <h1 className={styles.title}>Hỗ trợ</h1>
      <p className={styles.lede}>Nhắn Zalo kèm mã đơn, shop phản hồi ngay.</p>
      <a className={`${styles.primary} ${styles.wide}`} href={zalo} rel="noopener noreferrer" target="_blank">
        <MessageCircle aria-hidden="true" size={17} /> Nhắn Zalo
      </a>
      <div className={styles.secondaryRow}>
        <a className={styles.secondary} href={SHOP_ZALO_GROUP_URL} rel="noopener noreferrer" target="_blank">
          <UsersRound aria-hidden="true" size={16} /> Nhóm Zalo
        </a>
        <a className={styles.secondary} href={SHOP_FACEBOOK_URL} rel="noopener noreferrer" target="_blank">
          <FacebookIcon size={17} /> Facebook
        </a>
      </div>
      <div className={styles.links}>
        <Link href="/order"><Package aria-hidden="true" size={15} /> Tra đơn</Link>
        <Link href="/huong-dan"><BookOpen aria-hidden="true" size={15} /> Hướng dẫn &amp; chính sách</Link>
      </div>
    </>
  );
}

/**
 * "Tra đơn" and "Hỗ trợ" pages: one paper card centred on the desk, title, one line and the action.
 * No store footer: the card already links to Zalo, the group, Facebook and the guide, so the page fits
 * one screen without scrolling.
 */
export function ServiceDesk({
  customer,
  mode,
  support,
}: {
  customer: HeaderCustomer | null;
  mode: "lookup" | "support";
  support: PaymentSettings;
}) {
  const zalo = supportContactHref(support);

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
    </VintageShell>
  );
}
