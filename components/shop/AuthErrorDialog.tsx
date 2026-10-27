"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { AlertCircle, ArrowRight, X } from "lucide-react";
import { authFeedback } from "@/lib/client/auth-feedback";
import styles from "./minimal-customer-auth.module.css";

export function AuthErrorDialog({ error, onClose }: { error: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const feedback = authFeedback(error);

  useEffect(() => {
    if (error && !dialog.current?.open) dialog.current?.showModal();
    if (!error && dialog.current?.open) dialog.current.close();
  }, [error]);

  return (
    <dialog ref={dialog} className={styles.errorDialog} role="alertdialog"
      aria-labelledby="auth-error-title" aria-describedby="auth-error-message" onClose={onClose}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.current?.close();
      }}>
      <button type="button" className={styles.dialogClose} aria-label="Đóng thông báo" onClick={() => dialog.current?.close()}><X size={20} /></button>
      <span className={styles.dialogIcon} aria-hidden="true"><AlertCircle size={26} /></span>
      <h2 id="auth-error-title">{feedback.title}</h2>
      <p id="auth-error-message">{feedback.message}</p>
      {feedback.login ? (
        <div className={styles.dialogActions}>
          <Link href="/login" className={styles.action} onClick={() => dialog.current?.close()}>Đến trang đăng nhập <ArrowRight size={18} /></Link>
          <button type="button" className={styles.textButton} onClick={() => dialog.current?.close()}>Sửa thông tin đăng ký</button>
        </div>
      ) : <button type="button" className={styles.action} onClick={() => dialog.current?.close()}>Đã hiểu <CheckMark /></button>}
    </dialog>
  );
}

function CheckMark() {
  return <span aria-hidden="true">✓</span>;
}
