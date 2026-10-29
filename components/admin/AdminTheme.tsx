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

export function AdminThemeToggle() {
  const theme = useAdminTheme();

  return (
    <div
      aria-label="Giao diện quản trị"
      className="relative inline-grid grid-cols-2 rounded-full border border-white/10 bg-black/25 p-1 shadow-inner"
      role="group"
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          theme === "dark"
            ? "translate-x-full bg-gradient-to-b from-slate-700 to-slate-800 shadow-[0_2px_8px_rgba(0,0,0,0.45)] ring-1 ring-white/15"
            : "translate-x-0 bg-gradient-to-b from-[#f5ebdc] to-[#e4d2b4] shadow-[0_2px_8px_rgba(213,176,120,0.28)]",
        )}
      />
      <button
        aria-label="Dùng giao diện sáng"
        aria-pressed={theme === "light"}
        className={cn(
          "relative z-10 grid h-7 w-7 place-items-center rounded-full transition-colors duration-200 cursor-pointer",
          theme === "light" ? "text-slate-900" : "text-slate-400 hover:text-slate-200",
        )}
        onClick={() => setAdminTheme("light")}
        title="Giao diện sáng"
        type="button"
      >
        <Sun size={14} className={cn("transition-transform duration-300", theme === "light" ? "scale-100 rotate-0" : "scale-90 -rotate-45")} />
      </button>
      <button
        aria-label="Dùng giao diện tối"
        aria-pressed={theme === "dark"}
        className={cn(
          "relative z-10 grid h-7 w-7 place-items-center rounded-full transition-colors duration-200 cursor-pointer",
          theme === "dark" ? "text-[#f3e9d6]" : "text-slate-400 hover:text-slate-200",
        )}
        onClick={() => setAdminTheme("dark")}
        title="Giao diện tối"
        type="button"
      >
        <Moon size={14} className={cn("transition-transform duration-300", theme === "dark" ? "scale-100 rotate-0" : "scale-90 rotate-12")} />
      </button>
    </div>
  );
}
