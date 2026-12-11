// Local UI regression checks. Every authentication request is intercepted.
// Never use this script to exercise real credentials or create an account.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const origin = new URL(process.argv[2] || "http://localhost:3000").origin;
assert.ok(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin), "Local origins only");
const output = "artifacts/login-motion";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "chrome" } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(15_000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => {
  const mockedFailure = message.text().includes("Failed to load resource") && message.location().url.includes("/api/auth/");
  if (message.type() === "error" && !mockedFailure) errors.push(message.text());
});
await page.addInitScript(() => {
  window.motionChecks = { entrances: [], shifts: 0 };
  document.addEventListener("animationstart", event => {
    if (/authTextReveal|authCardReveal|authLineReveal/.test(event.animationName)) window.motionChecks.entrances.push(event.animationName);
  });
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.motionChecks.shifts += entry.value;
  }).observe({ type: "layout-shift", buffered: true });
});

let response = { status: 401, json: { ok: false, message: "Thông tin đăng nhập không đúng." } };
let waitForLogin = null;
const requests = [];
let arrivedAt = 0;
const destinationHtml = '<!doctype html><html lang="vi"><title>Destination fixture</title><body><h1>Destination fixture</h1><a href="/login">Login</a></body></html>';
// Isolate unrelated local services: the maintenance proxy currently blocks
// /icon.png (503), and the activity endpoint returns 500 in this environment.
await page.route(`${origin}/icon.png`, async route => route.fulfill({ contentType: "image/png", body: await readFile("public/brand/acc-re-logo.png") }));
await page.route(`${origin}/api/activity`, route => route.fulfill({ json: { ok: true } }));
await page.route("**/api/auth/**", async route => {
  const path = new URL(route.request().url()).pathname;
  if (path === "/api/auth/csrf") return route.fulfill({ json: { ok: true, token: "ui-test-only" } });
  if (path === "/api/auth/login") {
    requests.push(route.request().postDataJSON());
    if (waitForLogin) await waitForLogin;
    arrivedAt = Date.now();
    return route.fulfill(response);
  }
  if (path === "/api/auth/register/availability") return route.fulfill({ json: { ok: true, available: { phone: true, email: true } } });
  if (path === "/api/auth/register/email-code") return route.fulfill({ json: { ok: true, retryAfter: 60 } });
  if (path === "/api/auth/register") return route.fulfill({ json: { ok: true, pendingApproval: true } });
  return route.fulfill({ status: 400, json: { ok: false } });
});
await page.route(`${origin}/__motion-previous`, route => route.fulfill({ contentType: "text/html", body: "<h1>Previous fixture</h1>" }));
for (const path of ["/", "/otp"]) {
  await page.route(`${origin}${path}`, route => route.fulfill({ contentType: "text/html", body: destinationHtml }));
}
const loginButton = () => page.getByRole("button", { name: "Đăng nhập", exact: true });
const contact = () => page.locator('input[name="contact"]');
const password = () => page.locator('input[name="password"]');
const feedback = () => page.locator("#login-password-feedback");
async function loginPage() {
  await page.goto(`${origin}/login`, { waitUntil: "networkidle" });
  await loginButton().waitFor();
}
async function fill() {
  await contact().fill("0900000001");
  await password().fill("Fixture-password-only!");
}

try {
  await loginPage();
  await page.waitForFunction(() => document.querySelector("main").dataset.entrance === "complete");
  const initial = await page.evaluate(() => ({ ...window.motionChecks, background: getComputedStyle(document.querySelector("main")).backgroundColor }));
  assert.notEqual(initial.background, "rgb(255, 255, 255)");
  assert.ok(initial.entrances.some(name => name.includes("authCardReveal")), "Entrance must run");
  assert.ok(initial.shifts < .01, `Entrance caused layout shift: ${initial.shifts}`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), "1440x900 composition must fit");
  const logo = page.locator('[class*="brandLogo"] img');
  assert.ok(await logo.evaluate(image => image.naturalWidth > 0 && image.src.includes("acc-re-logo")), "Brand must use the loaded original logo asset");
  for (const selector of ['[class*="lotusArt"] img', '[class*="cloudHigh"] img']) {
    assert.ok(await page.locator(selector).evaluate(image => image.naturalWidth > 0), "Generated decorative assets must load");
  }
  assert.equal(await page.getByText("Digital merchant archive", { exact: true }).count(), 0, "Removed tagline must stay removed");
  assert.equal(await page.locator('img[src^="/vintage-frame/corner-"]').count(), 8, "Outer and document corners must use the original assets");
  assert.notEqual(await page.locator('[class*="botanicalScene"]').evaluate(element => getComputedStyle(element).maskImage), "none", "Artwork must blend inside the frame");
  const lotus = page.locator('[class*="lotusPlant"]');
  const transformBefore = await lotus.evaluate(element => getComputedStyle(element).transform);
  await page.waitForTimeout(250);
  assert.notEqual(await lotus.evaluate(element => getComputedStyle(element).transform), transformBefore, "Lotus ambient motion must remain active after entrance");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => document.querySelector("main").dataset.motionPaused === "true");
  assert.equal(await lotus.evaluate(element => getComputedStyle(element).animationPlayState), "paused", "Hidden pages must pause ambient work");
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => document.querySelector("main").dataset.motionPaused === "false");
  assert.equal(await page.locator('[class*="motionControl"]').count(), 0, "Motion control must stay removed");
  assert.equal(await page.getByText("THÀNH VIÊN ACCRE", { exact: true }).count(), 0, "Membership label must be ACCRE");
  const cloud = page.locator('[class*="cloudCenter"]');
  assert.equal(await cloud.evaluate(element => getComputedStyle(element).animationDuration), "12s");
  assert.ok(await cloud.evaluate(element => element.getAnimations().every(animation => animation.effect.getKeyframes().every(frame => !("opacity" in frame)))), "Cloud motion must use a trajectory, not fading");
  if (await page.evaluate(() => matchMedia("(pointer: fine)").matches)) {
    await page.mouse.move(1320, 700);
    await page.waitForFunction(() => document.querySelector('[class*="artDepth"]').style.getPropertyValue("--art-x") !== "0px");
  }
  await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
  const count = initial.entrances.length;
  await fill();
  await password().focus();
  await page.getByRole("button", { name: "Hiện mật khẩu", exact: true }).click();
  assert.equal(await password().getAttribute("type"), "text");
  assert.equal(await page.evaluate(() => document.activeElement.name), "password", "Pointer toggle preserves focus");
  assert.equal(await password().inputValue(), "Fixture-password-only!");
  await page.getByRole("button", { name: "Ẩn mật khẩu", exact: true }).click();
  assert.equal(await password().getAttribute("type"), "password");
  assert.equal(await page.evaluate(() => window.motionChecks.entrances.length), count, "No replay on input re-render");
  await contact().focus(); await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.name), "password");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Hiện mật khẩu");

  // Simulate password-manager edits without React change events.
  await page.locator("form").evaluate(form => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    set.call(form.querySelector('[name="contact"]'), "0900000002");
    set.call(form.querySelector('[name="password"]'), " Autofill-fixture! ");
    form.querySelector('[name="remember"]').checked = false;
  });
  const buttonBefore = await loginButton().boundingBox();
  const fieldBefore = await password().boundingBox();
  let release;
  waitForLogin = new Promise(resolve => { release = resolve; });
  const beforeCount = requests.length;
  await page.locator("form").evaluate(form => {
    for (let i = 0; i < 3; i++) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await page.locator('form[aria-busy="true"]').waitFor();
  assert.ok(await password().isDisabled());
  assert.equal((await page.getByRole("button", { name: "Đang xử lý…", exact: true }).boundingBox()).height, buttonBefore.height);
  await page.waitForTimeout(100);
  assert.equal(requests.length - beforeCount, 1, "Synchronous duplicate submits must be ignored");
  await page.screenshot({ path: `${output}/loading.png`, fullPage: true });
  release(); waitForLogin = null;
  await feedback().getByText("Thông tin đăng nhập không đúng.", { exact: true }).waitFor();
  assert.equal(page.url(), `${origin}/login`);
  assert.equal(requests.at(-1).phone, "0900000002");
  assert.equal(requests.at(-1).password, " Autofill-fixture! ");
  assert.equal(requests.at(-1).rememberMe, false);
  assert.equal(await password().inputValue(), " Autofill-fixture! ");
  assert.equal(await password().getAttribute("aria-invalid"), "true");
  assert.equal((await password().boundingBox()).y, fieldBefore.y, "Credential feedback must not move fields");
  await page.screenshot({ path: `${output}/error.png`, fullPage: true });

  response = { status: 429, json: { ok: false, message: "Đăng nhập quá nhiều lần. Vui lòng thử lại sau." } };
  await loginButton().click(); await feedback().getByText(response.json.message, { exact: true }).waitFor();
  assert.equal(await password().getAttribute("aria-invalid"), "false");
  response = { status: 200, json: { ok: false } };
  await loginButton().click(); await feedback().getByText("Chưa thể xác nhận đăng nhập. Vui lòng thử lại.", { exact: true }).waitFor();
  assert.equal(page.url(), `${origin}/login`, "A 200 response without ok:true must not redirect");

  // Full navigation succeeds only after the mocked server response.
  await page.goto(`${origin}/__motion-previous`);
  await loginPage(); await fill();
  response = { status: 200, json: { ok: true, redirectTo: "/" } };
  await password().press("Enter");
  await page.getByRole("button", { name: "Đăng nhập thành công", exact: true }).waitFor();
  assert.equal(page.url(), `${origin}/login`, "Success UI precedes navigation");
  await page.screenshot({ path: `${output}/success.png` });
  await page.waitForURL(`${origin}/`);
  assert.ok(Date.now() - arrivedAt < 1500, "Success must not delay navigation excessively");
  await page.goBack(); await page.getByRole("heading", { name: "Previous fixture" }).waitFor();
  assert.equal(page.url(), `${origin}/__motion-previous`, "Existing replace navigation preserves history semantics");

  await loginPage();
  await page.locator('a[href="/register"]').click();
  await page.getByRole("heading", { name: "Tạo tài khoản", exact: true }).waitFor();
  await page.goBack(); await loginButton().waitFor();
  assert.ok(await loginButton().isEnabled());
  assert.equal(await page.locator("form").getAttribute("data-login-state"), "idle");

  await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector('input[name="contact"]')?.disabled === false);
  await contact().focus();
  await page.waitForFunction(() => document.querySelector("main").dataset.entrance === "complete");
  const emptyButtonTop = await loginButton().evaluate(button => button.offsetTop);
  await loginButton().click();
  await page.locator("#login-contact-feedback").getByText("Vui lòng nhập SĐT hoặc email.", { exact: true }).waitFor();
  assert.equal(await loginButton().evaluate(button => button.offsetTop), emptyButtonTop, "Native validation uses reserved feedback space");

  // The shared registration flow must still progress after the submit lock changes.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/register`, { waitUntil: "networkidle" });
  await contact().fill("0900000001");
  await page.locator('input[name="email"]').fill("motion-fixture@example.test");
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await page.getByRole("heading", { name: "Đặt mật khẩu", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.name), "password");
  await page.getByRole("button", { name: "Sửa thông tin", exact: false }).click();
  await page.getByRole("heading", { name: "Tạo tài khoản", exact: true }).waitFor();
  assert.equal(await contact().inputValue(), "0900000001");
  assert.equal(await page.evaluate(() => document.activeElement.name), "contact");
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await page.getByRole("heading", { name: "Đặt mật khẩu", exact: true }).waitFor();
  await password().fill("Fixture-password-only!");
  await page.locator('input[name="confirm"]').fill("Fixture-password-only!");
  await page.locator('input[name="agree"]').check();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), "Registration password step must fit 390x844");
  await page.getByRole("button", { name: "Nhận mã xác thực", exact: true }).click();
  await page.getByRole("heading", { name: "Xác thực email", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.name), "code");
  await page.locator('input[name="code"]').fill("123456");
  await page.getByRole("button", { name: "Xác thực và đăng ký", exact: true }).click();
  await page.getByRole("heading", { name: "Đăng ký thành công", exact: true }).waitFor();

  for (const [width, height] of [[1920, 1080], [1024, 768], [768, 1024], [390, 844], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width, height }); await loginPage();
    await page.waitForFunction(() => document.querySelector("main").dataset.entrance === "complete");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow ${width}`);
    if (width === 390) assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), "390x844 composition must fit");
    await page.screenshot({ path: `${output}/${width}x${height}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" }); await loginPage();
  assert.ok(await page.locator("main").evaluate(main => [...main.querySelectorAll("*")].every(el => getComputedStyle(el).animationName === "none")));
  await fill(); response = { status: 200, json: { ok: true, redirectTo: "/otp" } };
  await password().press("Enter"); await page.waitForURL(`${origin}/otp`);
  assert.ok(Date.now() - arrivedAt < 1000);
  assert.deepEqual(errors, [], "No browser runtime or console errors");
  console.log("PASS: original corners/tagline removal, masked artwork, ambient motion/pause, entrance/CLS, no replay, focus/toggle/autofill, pending/double-submit, failures, success/redirects, keyboard/Back, six viewports and reduced motion. All auth endpoints mocked.");
} finally {
  await browser.close();
}
