import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import postgres from "postgres";
import { chromium } from "playwright";

const state = JSON.parse(await readFile(".secrets/otp-portal-preview/connection.json", "utf8"));
assert.equal(new URL(state.ownerUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).pathname, "/accre_otp_preview");
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
const sql = postgres(state.ownerUrl, { max: 1, onnotice: () => {} });
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  // Force the missing-SSE case that previously left an empty catalog loading.
  await page.route("**/api/products/stream", route => route.fulfill({ contentType: "text/event-stream", body: ": no revision\n\n" }));
  try {
    await sql`update public.shop_products set is_active=false where slug like 'preview-%'`;
    await page.goto(state.appUrl, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.getByRole("heading", { name: "Chưa có sản phẩm phù hợp", exact: true }).waitFor({ timeout: 10000 });
    assert.equal(await page.getByRole("status", { name: "Đang tải danh mục sản phẩm", exact: true }).count(), 0);
  } catch (error) {
    await mkdir("artifacts/otp-portal-preview", { recursive: true });
    await page.screenshot({ path: "artifacts/otp-portal-preview/storefront-local-empty-debug.png" });
    console.log((await page.locator("body").innerText()).slice(0, 2000), errors);
    throw error;
  } finally {
    await sql`update public.shop_products set is_active=true where slug like 'preview-%'`;
  }
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".vintage-product-grid > *").first().waitFor();
  await page.getByRole("status").filter({ hasText: "Đang mở kho lưu trữ" }).waitFor({ state: "detached" });
  assert.equal(await page.locator(".vintage-product-grid > *").count(), 6);
  assert.equal(await page.getByRole("status", { name: "Đang tải danh mục sản phẩm", exact: true }).count(), 0);
  await mkdir("artifacts/otp-portal-preview", { recursive: true });
  await page.screenshot({ path: "artifacts/otp-portal-preview/storefront-local-products-desktop.png" });
  await page.locator(".vintage-product-grid").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "artifacts/otp-portal-preview/storefront-local-catalog-desktop.png" });
  await page.getByRole("tab", { name: "Design", exact: true }).click();
  assert.equal(await page.locator(".vintage-product-grid > *").count(), 2);
  await page.getByRole("tab", { name: "Tất cả", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".vintage-product-grid > *").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: "artifacts/otp-portal-preview/storefront-local-products-mobile.png" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const response = await fetch(`${state.appUrl}/api/products`);
  const result = await response.json();
  assert.equal(result.data.length, 6);
  assert.deepEqual(errors, []);
  console.log("PASS: empty catalog stops loading without SSE, six local sample products, categories, desktop/mobile rendering and public API.");
} finally { await browser.close(); await sql.end({ timeout: 1 }); }
