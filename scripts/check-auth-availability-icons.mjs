// UI verification with every auth API request mocked. Never sends an email,
// checks a real identity, creates an account, or submits a login.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:3017').origin;
assert.ok(['http://127.0.0.1:3017','https://accre-shop.vercel.app'].includes(origin));
const browser = await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000},locale:'vi-VN'});
  let fail = false;
  await page.route('**/api/auth/**',async route => {
    const pathname = new URL(route.request().url()).pathname;
    if(pathname==='/api/auth/csrf') return route.fulfill({json:{token:'ui-test-only'}});
    if(pathname==='/api/auth/register/availability') {
      const body = route.request().postDataJSON();
      await new Promise(resolve=>setTimeout(resolve,600));
      if(fail) return route.fulfill({status:503,json:{ok:false}});
      return route.fulfill({json:{ok:true,available:{phone:body.phone ? body.phone!=='0900000097' : null,
        email:body.email ? body.email!=='taken@example.invalid' : null}}});
    }
    return route.fulfill({status:400,json:{ok:false,message:'UI check does not submit auth.'}});
  });
  await page.goto(`${origin}/register`,{waitUntil:'networkidle',timeout:120000});
  const phone = page.locator('input[name="contact"]');
  const email = page.locator('input[name="email"]');
  const next = page.getByRole('button',{name:'Tiếp tục',exact:true});
  async function state(field,status) {
    await page.locator(`input[name="${field}"][data-availability="${status}"]`).waitFor();
  }
  async function color(field,value) {
    await page.waitForFunction(({field,value})=>getComputedStyle(document.querySelector(`input[name="${field}"]`)).color===value,{field,value});
  }
  await state('contact','idle');
  await phone.fill('0900000098');
  await email.fill('available@example.invalid');
  await state('email','checking');
  const checking = email.locator('..').locator('circle');
  assert.match(await checking.evaluate(element=>getComputedStyle(element).animationName),/spin/);
  assert.ok(await next.isDisabled());
  await state('contact','available');
  await state('email','available');
  await color('email','rgb(123, 222, 165)');
  assert.ok(await next.isEnabled());
  assert.equal(await page.getByText('Có thể sử dụng',{exact:false}).count(),0);
  const successText = page.locator('#email-availability');
  assert.equal(await successText.evaluate(element=>getComputedStyle(element).clipPath),'inset(50%)');
  const path = email.locator('..').locator('path');
  assert.equal(await path.getAttribute('d'),'M5 12.5 9.5 17 19 7');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('input[name="email"]').parentElement.querySelector('path')).strokeDashoffset==='0px');
  await mkdir('artifacts/deploy-check',{recursive:true});
  const suffix=origin.startsWith('https:')?'production':'local';
  await page.screenshot({path:`artifacts/deploy-check/availability-icons-${suffix}-valid.png`,fullPage:true});

  await email.fill('taken@example.invalid');
  await state('email','duplicate');
  assert.equal(await email.getAttribute('aria-invalid'),'true');
  await color('email','rgb(242, 139, 130)');
  assert.equal(await path.getAttribute('d'),'M7 7 17 17 M17 7 7 17');
  assert.ok(await next.isDisabled());
  await page.locator('#email-availability').getByRole('link',{name:'Đăng nhập',exact:true}).waitFor();
  await phone.fill('0900000097');
  await state('contact','duplicate');
  assert.equal(await phone.getAttribute('aria-invalid'),'true');
  await email.fill('not-an-email');
  await phone.focus();
  await state('email','invalid');
  assert.ok(await next.isDisabled());
  await page.screenshot({path:`artifacts/deploy-check/availability-icons-${suffix}-invalid.png`,fullPage:true});

  fail=true;
  await phone.fill('0900000098');
  await email.fill('error@example.invalid');
  await state('email','error');
  assert.ok(await next.isDisabled());
  assert.equal(await email.getAttribute('aria-invalid'),'false','A network error must not claim the email is invalid');
  fail=false;
  await page.getByRole('button',{name:'Thử lại',exact:true}).click();
  await state('email','available');
  await state('contact','available');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await path.evaluate(element=>getComputedStyle(element).animationName),'none');
  assert.equal(await path.evaluate(element=>getComputedStyle(element).strokeDashoffset),'0px');
  await page.setViewportSize({width:390,height:844});
  const inputBox = await email.boundingBox();
  const iconBox = await email.locator('..').locator('svg').boundingBox();
  assert.ok(iconBox.x>=inputBox.x && iconBox.x+iconBox.width<=inputBox.x+inputBox.width);
  await page.screenshot({path:`artifacts/deploy-check/availability-icons-${suffix}-mobile.png`,fullPage:true});
  console.log(`PASS ${origin}: inline spinner → green tick/value; duplicate and malformed red crosses; retry/error semantics; no success text; blocked Continue until available; reduced motion and mobile icon bounds. Auth APIs mocked throughout.`);
} finally { await browser.close(); }
