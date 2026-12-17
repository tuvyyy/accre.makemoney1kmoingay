"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { csrfHeader } from "@/lib/client/csrf";

export function CustomerLogoutButton({ className = "", title }: { className?: string; title?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST", headers: csrfHeader("customer_csrf") }).catch(() => null);
    router.replace("/");
    router.refresh();
  }
  return <button aria-busy={busy} className={`inline-flex items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-50 ${className}`} disabled={busy} onClick={logout} title={title} type="button">{busy ? <InlineLoader label="Đang đăng xuất" size={16} /> : <LogOut size={16} />}{busy ? "Đang đăng xuất" : "Đăng xuất"}</button>;
}
