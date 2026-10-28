// Visual verification only. All auth API requests are intercepted: no real
// registration, availability query, login attempt or email is sent.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:3017').origin;
assert.ok(['http://127.0.0.1:3017','https://accre-shop.vercel.app'].includes(origin));
const browser = await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000},locale:'vi-VN'});
  await page.route('**/api/auth/**',route => {
    const pathname = new URL(route.request().url()).pathname;
    if(pathname==='/api/auth/csrf') return route.fulfill({json:{token:'ui-test-only'}});
    if(pathname==='/api/auth/register/availability') return route.fulfill({json:{ok:true,available:{phone:true,email:true}}});
    if(pathname==='/api/auth/register/email-code') return route.fulfill({json:{ok:true,retryAfter:60,expiresIn:600}});
    return route.fulfill({status:400,json:{ok:false,message:'Verification does not submit accounts.'}});
  });
  const response = await page.goto(`${origin}/register`,{waitUntil:'networkidle',timeout:120000});
  assert.equal(response.status(),200);
  await page.getByText('(shop sẽ hỗ trợ qua số này)',{exact:false}).waitFor();
  assert.equal(await page.getByText('MỘT KHỞI ĐẦU MỚI',{exact:true}).count(),0);
  assert.equal(await page.getByText('Bắt đầu bằng thông tin liên hệ của bạn.',{exact:true}).count(),0);
  assert.equal(await page.getByText('Đã có tài khoản? Đăng nhập',{exact:true}).count(),0);
  async function requiredFields() {
    const checks = await page.locator('input[required]').evaluateAll(inputs=>inputs.map(input=>{
      const label=input.closest('label');
      const star=[...label.querySelectorAll('span')].find(span=>span.textContent.trim()==='*');
      return {name:input.name,star:!!star,color:star?getComputedStyle(star).color:null};
    }));
    assert.ok(checks.length>0);
    for(const field of checks) assert.deepEqual({star:field.star,color:field.color},{star:true,color:'rgb(239, 83, 80)'},field.name);
    return checks.map(field=>field.name);
  }
  assert.deepEqual(await requiredFields(),['contact','email']);
  await mkdir('artifacts/deploy-check',{recursive:true});
  const suffix = origin.startsWith('https:')?'production':'local';
  await page.screenshot({path:`artifacts/deploy-check/register-${suffix}-verified.png`,fullPage:true});
  await page.locator('input[name="contact"]').fill('0900000098');
  await page.locator('input[name="email"]').fill('visual-check@example.invalid');
  await page.getByRole('button',{name:'Tiếp tục',exact:true}).click();
  await page.locator('input[name="confirm"]').waitFor();
  assert.deepEqual(await requiredFields(),['password','confirm','agree']);
  await page.locator('input[name="password"]').fill('VisualCheck!2026');
  await page.locator('input[name="confirm"]').fill('VisualCheck!2026');
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'Nhận mã xác thực',exact:true}).click();
  await page.locator('input[name="code"]').waitFor();
  assert.deepEqual(await requiredFields(),['code']);
  await page.goto(`${origin}/login`,{waitUntil:'networkidle'});
  assert.deepEqual(await requiredFields(),['contact','password']);
  console.log(`PASS ${origin}: Zalo support note, required red stars on every stage/login and removed redundant registration text. All auth requests mocked; no email or account created.`);
} finally { await browser.close(); }
