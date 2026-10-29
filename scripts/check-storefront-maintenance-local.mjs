import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const s = JSON.parse(
  await readFile(".secrets/otp-portal-preview/connection.json", "utf8"),
);
assert.equal(new URL(s.appUrl).hostname, "127.0.0.1");
assert.notEqual(s.storefrontMaintenance, false, "Start the preview with npm run otp:local -- --storefront-maintenance before checking maintenance.");
for (const path of [
  "/",
  "/products",
  "/product/test",
  "/checkout/test",
  "/account",
  "/order/test",
  "/anything-custom",
  "/products/example.png",
]) {
  const r = await fetch(s.appUrl + path, {
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(r.status, 503, path);
  assert.match(await r.text(), /Hệ thống đang bảo trì/);
  assert.equal(r.headers.get("cache-control"), "no-store");
}
for (const path of [
  "/api/products",
  "/api/orders",
  "/api/settings",
  "/api/vouchers/validate",
]) {
  const r = await fetch(s.appUrl + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  assert.equal(r.status, 503, path);
  assert.equal((await r.json()).error, "STOREFRONT_MAINTENANCE");
}
for (const path of ["/login", "/register", "/admin/users"]) {
  const r = await fetch(s.appUrl + path);
  assert.equal(r.status, 200, path);
  assert.ok(!(await r.text()).includes("<h1>Hệ thống đang bảo trì</h1>"));
}
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "msedge" } : {}),
});
try {
  await mkdir("artifacts/otp-portal-preview", { recursive: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(s.appUrl + "/");
  await page.getByRole("heading", { name: "Hệ thống đang bảo trì" }).waitFor();
  await page.screenshot({
    path: "artifacts/otp-portal-preview/storefront-maintenance.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL(s.appUrl + "/login");
  await page.getByRole("heading", { name: "Đăng nhập", exact: true }).waitFor();
  console.log(
    "PASS: Trang bán hàng và API bị khóa; login/register/admin mở; giao diện bảo trì dẫn đúng tới đăng nhập.",
  );
} finally {
  await browser.close();
}
