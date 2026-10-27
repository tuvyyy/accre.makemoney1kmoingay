// UI state verification only. Mail and registration POSTs are intercepted so
// this can safely run against the Gmail preview without sending an email.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
const state = JSON.parse(await readFile(new URL("../.secrets/otp-portal-preview/connection.json", import.meta.url), "utf8"));
assert.equal(new URL(state.appUrl).hostname,"127.0.0.1");
const browser = await chromium.launch({headless:true,...(process.platform==="win32"?{channel:"msedge"}:{})});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},locale:"vi-VN"});
  await page.route(`${state.appUrl}/api/auth/register/email-code`, route => route.fulfill({json:{ok:true,retryAfter:60,expiresIn:600}}));
  await page.route(`${state.appUrl}/api/auth/register`, route => route.fulfill({json:{ok:true,pendingApproval:false}}));
  await page.goto(`${state.appUrl}/register`,{waitUntil:"networkidle"});
  await page.getByRole("heading",{name:"Tạo kết nối mới.",exact:true}).waitFor();
  await page.getByLabel("Số điện thoại Zalo",{exact:true}).fill("0900000098");
  await page.getByLabel("Email nhận mã xác thực",{exact:true}).fill("ui-auto@preview.invalid");
  await page.getByRole("button",{name:"Tiếp tục",exact:true}).click();
  await page.getByLabel("Mật khẩu",{exact:true}).fill("OtpLocalTest!2026");
  await page.getByLabel("Xác nhận mật khẩu",{exact:true}).fill("OtpLocalTest!2026");
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"Nhận mã xác thực",exact:true}).click();
  await page.getByLabel("Mã xác thực email",{exact:true}).waitFor({timeout:15000}).catch(async error=>{
    console.error("Form state:",JSON.stringify({url:page.url(),alerts:await page.getByRole("alert").allTextContents(),
      invalid:await page.locator("input:invalid").evaluateAll(elements=>elements.map(e=>({name:e.name,message:e.validationMessage})))}));
    await page.screenshot({path:"artifacts/otp-portal-preview/approval-ui-failure.png",fullPage:true});
    throw error;
  });
  await page.getByLabel("Mã xác thực email",{exact:true}).fill("123456");
  await page.getByRole("button",{name:"Xác thực và đăng ký",exact:true}).click();
  await page.getByText("Bạn có thể đăng nhập ngay bằng tài khoản vừa tạo.",{exact:true}).waitFor();
  assert.equal(await page.getByText("Shop cần duyệt tài khoản trước khi bạn có thể đăng nhập.",{exact:true}).count(),0);
  assert.equal(await page.getByRole("link",{name:"Về đăng nhập",exact:true}).getAttribute("href"),"/login");
  await page.getByText("Đang mở kho lưu trữ",{exact:false}).waitFor({state:"hidden"});
  await page.screenshot({path:"artifacts/otp-portal-preview/registration-auto-approved.png",fullPage:true});
  console.log("PASS: Form báo đăng nhập ngay sau xác thực, không còn chờ admin; không gửi email thật.");
} finally { await browser.close(); }
