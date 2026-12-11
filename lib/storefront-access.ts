export function storefrontMaintenanceEnabled() {
  return process.env.STOREFRONT_MAINTENANCE_MODE !== "false";
}

export function isStorefrontPreviewPath(rawPath: string) {
  let path: string;
  try { path = decodeURIComponent(rawPath).replace(/\/+$/, "").toLowerCase() || "/"; }
  catch { return false; }
  if (path.includes("\\") || path.includes("//") || path.split("/").some(segment => segment === "." || segment === "..")) return false;
  if (path === "/" || path === "/forgot-password" || path === "/huong-dan") return true;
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
  if (["/favicon.ico", "/robots.txt"].includes(path)) return false;
  return true;
}

export const storefrontMaintenanceHtml = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Đang bảo trì · acc re</title><style>*{box-sizing:border-box}body{margin:0;background:#f6f5f2;color:#20231f;font-family:Arial,sans-serif;min-height:100dvh;display:grid;place-items:center;padding:24px}.card{width:100%;max-width:460px;background:white;border:1px solid #e4e4df;border-radius:24px;padding:40px 32px}.brand{font-size:18px;font-weight:700}.badge{margin-top:48px;color:#777b70;font-size:12px;letter-spacing:.12em;text-transform:uppercase}h1{font-size:30px;letter-spacing:-1px;line-height:1.2;margin:14px 0}p{color:#72756c;font-size:15px;line-height:1.7}a{display:block;text-align:center;padding:14px;border-radius:12px;text-decoration:none;font-size:14px;font-weight:600;background:#222820;color:#fff;margin-top:28px}.secondary{background:#f3f4f0;color:#333b2d;margin-top:10px}footer{font-size:12px;color:#92968c;margin-top:36px}</style></head><body><main class="card"><div class="brand">acc re<span style="color:#98a58a">.</span></div><div class="badge">Sẽ sớm trở lại</div><h1>Hệ thống đang bảo trì</h1><p>Shop đang chuẩn bị cửa hàng.<br>Bạn vẫn có thể đăng nhập và lấy OTP bình thường.</p><a href="/login">Đăng nhập</a><a class="secondary" href="/otp">Đến trang lấy OTP</a><footer>Cảm ơn bạn đã chờ.</footer></main></body></html>`;
