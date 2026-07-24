"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { csrfHeader } from "@/lib/client/csrf";

export function CustomerLogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST", headers: csrfHeader("customer_csrf") }).catch(() => null);
    router.replace("/");
    router.refresh();
  }
  return <button className="inline-flex items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-50" disabled={busy} onClick={logout} type="button"><LogOut size={16} />{busy ? "Đang đăng xuất" : "Đăng xuất"}</button>;
}
