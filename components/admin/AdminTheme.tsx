"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

type AdminTheme = "light" | "dark";

const STORAGE_KEY = "accre-admin-theme";
const CHANGE_EVENT = "accre-admin-theme-change";

function getThemeSnapshot(): AdminTheme {
  if (typeof window === "undefined") return "light";
  return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
}

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
  };
}

function useAdminTheme() {
  return useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => "light");
}

function setAdminTheme(theme: AdminTheme) {
  window.localStorage.setItem(STORAGE_KEY, theme);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function AdminThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useAdminTheme();
  return (
    <div className="admin-theme min-h-screen" data-admin-theme={theme} suppressHydrationWarning>
      {children}
    </div>
  );
}

export function AdminThemeToggle({ compact = false }: { compact?: boolean }) {
  const theme = useAdminTheme();

  if (compact) {
    const nextTheme: AdminTheme = theme === "dark" ? "light" : "dark";
    return (
      <button
        aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
        className="grid h-9 w-9 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-slate-300 transition hover:border-white/[0.16] hover:bg-white/[0.09] hover:text-white active:scale-95 cursor-pointer"
        onClick={() => setAdminTheme(nextTheme)}
        title={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
        type="button"
      >
        {theme === "dark" ? <Sun size={15} className="text-amber-300" /> : <Moon size={15} className="text-slate-300" />}
      </button>
    );
  }

  return (
    <div
      aria-label="Giao diện quản trị"
      className="relative inline-grid shrink-0 grid-cols-2 rounded-lg border border-white/12 bg-white/[0.05] p-1"
      role="group"
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md transition-transform duration-200 ease-out",
          theme === "dark"
            ? "translate-x-full bg-slate-700 shadow-sm"
            : "translate-x-0 bg-white shadow-sm",
        )}
      />
      <button
        aria-label="Dùng giao diện sáng"
        aria-pressed={theme === "light"}
        className={cn(
          "relative z-10 grid h-7 w-7 place-items-center rounded-md transition-colors duration-200 cursor-pointer",
          theme === "light" ? "text-slate-950" : "text-slate-400 hover:text-white",
        )}
        onClick={() => setAdminTheme("light")}
        title="Giao diện sáng"
        type="button"
      >
        <Sun size={14} />
      </button>
      <button
        aria-label="Dùng giao diện tối"
        aria-pressed={theme === "dark"}
        className={cn(
          "relative z-10 grid h-7 w-7 place-items-center rounded-md transition-colors duration-200 cursor-pointer",
          theme === "dark" ? "text-white" : "text-slate-400 hover:text-white",
        )}
        onClick={() => setAdminTheme("dark")}
        title="Giao diện tối"
        type="button"
      >
        <Moon size={14} />
      </button>
    </div>
  );
}
