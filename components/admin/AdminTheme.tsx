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
    <div aria-label="Giao diện quản trị" className="inline-flex rounded-md border border-white/15 bg-white/[0.05] p-1" role="group">
      <button
        aria-label="Dùng giao diện sáng"
        aria-pressed={theme === "light"}
        className={cn(
          "grid h-8 w-8 place-items-center rounded-sm transition",
          theme === "light" ? "bg-white text-slate-950" : "text-slate-400 hover:text-white",
        )}
        onClick={() => setAdminTheme("light")}
        title="Giao diện sáng"
        type="button"
      >
        <Sun size={15} />
      </button>
      <button
        aria-label="Dùng giao diện tối"
        aria-pressed={theme === "dark"}
        className={cn(
          "grid h-8 w-8 place-items-center rounded-sm transition",
          theme === "dark" ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white",
        )}
        onClick={() => setAdminTheme("dark")}
        title="Giao diện tối"
        type="button"
      >
        <Moon size={15} />
      </button>
    </div>
  );
}
