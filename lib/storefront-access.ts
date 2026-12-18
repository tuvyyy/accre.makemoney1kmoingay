export function storefrontMaintenanceEnabled() {
  return process.env.STOREFRONT_MAINTENANCE_MODE !== "false";
}

export function isStorefrontPreviewPath(rawPath: string) {
  let path: string;
  try { path = decodeURIComponent(rawPath).replace(/\/+$/, "").toLowerCase() || "/"; }
  catch { return false; }
  if (path.includes("\\") || path.includes("//") || path.split("/").some(segment => segment === "." || segment === "..")) return false;
  if (path === "/" || path === "/forgot-password" || path === "/huong-dan" || path === "/ho-tro") return true;
  return ["/products", "/product", "/checkout", "/order", "/account",
    "/api/products", "/api/orders", "/api/account", "/api/settings", "/api/vouchers"]
    .some(prefix => path === prefix || path.startsWith(prefix + "/"));
}

export function isStorefrontBlocked(rawPath: string) {
  let path: string;
  try {
    path = decodeURIComponent(rawPath).replace(/\/+$/, "").toLowerCase() || "/";
  } catch {
    return true;
  }
  if (path.includes("\\") || path.includes("//") || path.split("/").some(segment => segment === "." || segment === "..")) return true;
  const within = (prefix: string) =>
    path === prefix || path.startsWith(prefix + "/");
  if (within("/api")) {
    return [
      "/api/products",
      "/api/orders",
      "/api/account",
      "/api/settings",
      "/api/vouchers",
    ].some(within);
  }
  if (within("/admin") || path === "/admin-login") return false;
  if (
    ["/login", "/register", "/forgot-password", "/otp", "/otp/login", "/otp/register"].includes(
      path,
    )
  )
    return false;
  if (within("/_next")) return false;
  if (
    [
      "/fonts",
      "/catalog",
      "/vintage-frame",
      "/envelope",
      "/envelope-textures",
      "/telegram",
      "/support",
      "/brand",
    ].some(within) && /\.(?:svg|png|jpe?g|webp|gif|ico|avif|woff2?|ttf|otf)$/.test(path)
  )
    return false;
  if (
    [
      "/favicon.ico",
      "/robots.txt",
      "/icon.png",
      "/apple-touch-icon.png",
      "/apple-touch-icon-precomposed.png",
      "/manifest.json",
    ].includes(path)
  )
    return false;
  return true;
}

export { storefrontMaintenanceHtml } from "./storefront-maintenance-html";
