// Local, owner-operated experiment. No application imports, dotenv, database,
// saved browser profiles, storageState, HAR, screenshots, or trace recording.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { chromium } from "playwright";
import { assessCandidates, inspectSessionMetadata } from "./chatgpt-session-lab-core.mjs";

if (process.argv.includes("--help")) {
  console.log("node scripts/chatgpt-session-lab.mjs\nDùng acc thử không có khách. Tự đăng nhập trong ba cửa sổ OWNER/A/B.\nXem docs/chatgpt-session-identification-test.md. Không chạy npm run dev để làm bài thử này.");
  process.exit(0);
}
if (!stdin.isTTY) {
  console.error("Mở PowerShell tại thư mục dự án rồi chạy lệnh này để tự thao tác đăng nhập.");
  process.exit(1);
}

const rl = createInterface({ input: stdin, output: stdout });
const runSecret = randomBytes(32);
const observations = {};
const shapes = {};
const records = [];
const browsers = [];
const pages = {};
const pending = new Set();
let stopping = false;
const roles = ["OWNER", "A", "B"];
const reportPath = path.resolve(".secrets", "chatgpt-session-lab", `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
const record = (event, data = {}) => records.push({ event, at: new Date().toISOString(), ...data });

async function saveReport() {
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify({
    purpose: "EXPERIMENT_ON_OWNER_TEST_ACCOUNT",
    assessment: assessCandidates(observations),
    productionCustomerBinding: "NOT_IMPLEMENTED",
    releaseDecision: "BLOCKED_PENDING_REAL_CUSTOMER_BINDING_AND_VALIDATION",
    observations, shapes, records,
  }, null, 2), { mode: 0o600 });
  console.log(`Đã lưu báo cáo: ${reportPath}`);
}

async function observe(role, response) {
  if (stopping) return;
  const url = new URL(response.url());
  // Passive observation only of JSON responses requested by the ChatGPT UI.
  // Never request undocumented endpoints, inspect auth responses, or save bodies.
  if (url.origin !== "https://chatgpt.com" || response.request().method() !== "GET") return;
  if (!url.pathname.startsWith("/backend-api/") || !/sessions?(?:\/|$)|active[-_]sessions/i.test(url.pathname)) return;
  if (response.status() !== 200 || !response.headers()["content-type"]?.includes("application/json")) return;
  const length = Number(response.headers()["content-length"]);
  if (length > 256_000) return;
  const body = await response.text();
  if (body.length > 256_000 || stopping) return;
  const evidence = inspectSessionMetadata(JSON.parse(body), runSecret);
  if (evidence.shapes.length) shapes[role] = [...new Set([...(shapes[role] ?? []), ...evidence.shapes])].slice(0, 10);
  if (evidence.snapshots.length === 1) {
    observations[role] = { ...evidence.snapshots[0], at: new Date().toISOString() };
    console.log(`[${role}] Có mã ứng viên. Đây CHƯA phải định danh khách đã xác minh.`);
  } else if (evidence.snapshots.length > 1) {
    delete observations[role];
    console.log(`[${role}] Dữ liệu có nhiều danh sách ứng viên, chưa xác định.`);
  }
}

async function openRole(role) {
  if (pages[role] && !pages[role].isClosed()) {
    await pages[role].bringToFront();
    return;
  }
  const browser = await chromium.launch({ headless: false, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
  browsers.push(browser);
  const context = await browser.newContext({ locale: "en-US", viewport: null });
  context.on("response", (response) => {
    const work = observe(role, response).catch(() => {
      // Exception messages may contain URLs or response snippets. Never log them.
      record("METADATA_READ_UNAVAILABLE", { role });
    });
    pending.add(work);
    void work.finally(() => pending.delete(work));
  });
  const page = await context.newPage();
  pages[role] = page;
  await page.setContent(`<html lang="vi"><title>TEST ${role}</title><body style="font:20px system-ui;max-width:700px;margin:60px auto;padding:24px"><h1>Cửa sổ thử: ${role}</h1><p>Tự đăng nhập cùng một acc thử. Không dùng acc đang có khách.</p><p>Sau khi đăng nhập, tự mở Settings → Security → Active sessions.</p><p>Không dùng Log out all. Bạn tự chọn phiên cần thu hồi sau khi đã xác định.</p><a href="https://chatgpt.com/">Mở ChatGPT</a><p>Quay lại PowerShell để ghi nhận thao tác và xem kết quả.</p></body></html>`);
  record("WINDOW_OPENED", { role });
  console.log(`[${role}] Đã mở cửa sổ riêng. Khung này không dùng cookie của trình duyệt thường ngày.`);
}

async function main() {
  console.log("BÀI THỬ NHẬN DIỆN PHIÊN CHATGPT — CHƯA PHẢI TÍNH NĂNG PRODUCTION");
  console.log("Không kết nối database/web shop. Bạn tự nhập mật khẩu/OTP trực tiếp trên ChatGPT.");
  console.log("Chỉ dùng acc thử không có khách. Dừng nếu gặp CAPTCHA/403; không có cơ chế vượt chặn.");
  const answer = await rl.question("Gõ TEST để xác nhận dùng acc thử và mở cửa sổ OWNER: ");
  if (answer.trim() !== "TEST") return;
  await openRole("OWNER");
  console.log("Lệnh: a / b / owner: mở cửa sổ; mark a|b|owner: ghi giờ bạn xác nhận đã đăng nhập;");
  console.log("compare: xem mã ứng viên; result: ghi quan sát sau khi bạn tự thu hồi; save: lưu; quit: thoát.");
  while (true) {
    const command = (await rl.question("lab> ")).trim().toLowerCase();
    if (command === "quit") break;
    if (roles.includes(command.toUpperCase())) { await openRole(command.toUpperCase()); continue; }
    if (/^mark (a|b|owner)$/.test(command)) {
      const role = command.slice(5).toUpperCase();
      record("OWNER_REPORTED_SIGN_IN", { role });
      console.log("Đã ghi giờ do bạn xác nhận; không coi đây là bằng chứng đăng nhập tự động.");
    } else if (command === "compare") {
      await Promise.allSettled([...pending]);
      console.log(JSON.stringify(assessCandidates(observations), null, 2));
      console.log("CANDIDATE_ONLY cũng chưa đạt yêu cầu tự nhận diện trên máy khách. Xem hướng dẫn.");
    } else if (command === "result") {
      console.log("Chỉ ghi nhận sau khi bạn đã tự thao tác Log out đúng phiên thử và kiểm tra lại A/B.");
      const target = (await rl.question("Bạn đã thu hồi phiên nào? A/B (Enter để hủy): ")).trim().toUpperCase();
      if (!["A", "B"].includes(target)) continue;
      const targetOut = (await rl.question("Phiên mục tiêu đã mất quyền truy cập chưa? yes/no/unknown: ")).trim();
      const otherAlive = (await rl.question("Phiên còn lại vẫn dùng được? yes/no/unknown: ")).trim();
      const valid = new Set(["yes", "no", "unknown"]);
      if (!valid.has(targetOut) || !valid.has(otherAlive)) { console.log("Dữ liệu chưa hợp lệ, không ghi kết luận."); continue; }
      record("OWNER_REPORTED_REVOCATION_OBSERVATION", { target, targetOut, otherAlive });
      console.log("Đã ghi quan sát thủ công. Chưa chứng minh tự động ghép khách ↔ phiên ChatGPT.");
    } else if (command === "save") {
      await saveReport();
    } else console.log("Lệnh hợp lệ: a, b, owner, mark a, mark b, mark owner, compare, result, save, quit.");
  }
}

try {
  await main();
} catch {
  console.error("Bài thử dừng; chưa thể kết luận. Không có thông tin đăng nhập được ghi vào lỗi.");
  process.exitCode = 1;
} finally {
  stopping = true;
  rl.close();
  await Promise.allSettled(browsers.map((browser) => browser.close()));
  await Promise.allSettled([...pending]);
  if (browsers.length) await saveReport();
}
