export function csrfHeader(cookieName: "admin_csrf" | "customer_csrf" | "preauth_csrf"): Record<string, string> {
  if (typeof document === "undefined") return {};
  const value = document.cookie
    .split("; ")
    .find((item) => item.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  return value ? { "x-csrf-token": decodeURIComponent(value) } : {};
}

export function getAdminCsrfToken(): string {
  return csrfHeader("admin_csrf")["x-csrf-token"] ?? "";
}

export async function preauthCsrfHeader(signal?: AbortSignal, forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh) {
    const existing = csrfHeader("preauth_csrf");
    if (existing["x-csrf-token"]) return existing;
  }
  const response = await fetch("/api/auth/csrf", { cache: "no-store", signal });
  const body = await response.json() as { token?: unknown };
  if (!response.ok || typeof body.token !== "string") throw new Error("Could not initialize request protection");
  return { "x-csrf-token": body.token };
}
