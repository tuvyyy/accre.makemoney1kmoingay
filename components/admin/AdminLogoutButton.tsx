"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { csrfHeader } from "@/lib/client/csrf";

export function AdminLogoutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/auth/logout", { method: "POST", headers: csrfHeader("admin_csrf") });
      if (!response.ok) { setError("Chưa đăng xuất được. Vui lòng tải lại trang và thử lại."); return; }
      window.location.replace("/admin-login");
    } catch { setError("Không kết nối được máy chủ. Vui lòng thử đăng xuất lại."); }
    finally { setBusy(false); }
  }
  return <div className="shrink-0">
    <button type="button" aria-label="Đăng xuất admin" disabled={busy} onClick={() => { void logout(); }} className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50">
      <LogOut size={16} aria-hidden="true" />{busy ? "Đang đăng xuất…" : "Đăng xuất"}
    </button>
    {error && <p role="alert" className="absolute right-4 mt-2 max-w-xs rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 shadow-lg">{error}</p>}
  </div>;
}
