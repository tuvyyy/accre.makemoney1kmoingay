// Simulates password-manager edits without React change events. All auth calls
// are intercepted: never tests a real password or increments a login limit.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:3017').origin;
assert.ok(['http://127.0.0.1:3017','https://accre-shop.vercel.app'].includes(origin));
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try {
  const page=await browser.newPage();
  let posted;
  await page.route('**/api/auth/**',async route=>{
    const pathname=new URL(route.request().url()).pathname;
    if(pathname==='/api/auth/csrf') return route.fulfill({json:{token:'ui-test-only'}});
    if(pathname==='/api/auth/login') {
      posted=route.request().postDataJSON();
      return route.fulfill({status:401,json:{ok:false,message:'Mock login response.'}});
    }
    return route.fulfill({status:400,json:{ok:false}});
  });
  await page.goto(origin+'/login',{waitUntil:'networkidle',timeout:120000});
  await page.locator('input[name="contact"]').fill('0900000002');
  await page.locator('input[name="password"]').fill('Old-fixture-password');
  await page.locator('form').evaluate(form=>{
    const setValue=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    setValue.call(form.querySelector('input[name="contact"]'),'0900000001');
    setValue.call(form.querySelector('input[name="password"]'),' New-fixture-password! ');
    form.querySelector('input[name="remember"]').checked=false;
  });
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await page.getByText('Mock login response.',{exact:true}).waitFor();
  assert.equal(posted.phone,'0900000001','Must submit the identifier actually displayed, not stale React state');
  assert.equal(posted.password,' New-fixture-password! ','Must preserve the current password including whitespace');
  assert.equal(posted.rememberMe,false,'Must submit the current remember-me checkbox');
  console.log(`PASS ${origin}: login submits current password-manager values and checkbox state. Requests mocked; no real login attempt.`);
} finally {await browser.close();}
