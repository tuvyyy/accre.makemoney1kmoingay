import path from "node:path";
import { chromium } from "playwright";

const OUT_DIR = 'C:/Users/Thang/.gemini/antigravity/brain/a13429dd-3dd5-4923-b15a-086d7fd7cbe9';

const sizes = [
  { w: 1920, h: 1080, name: 'screenshot_desktop_1920.png' },
  { w: 1366, h: 768,  name: 'screenshot_desktop_1366.png' },
  { w: 768,  h: 1024, name: 'screenshot_tablet_768.png'  },
  { w: 375,  h: 812,  name: 'screenshot_mobile_375.png'  },
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  for (const s of sizes) {
    const context = await browser.newContext({ viewport: { width: s.w, height: s.h } });
    const page = await context.newPage();
    await page.goto('http://localhost:3000/envelope-card-test', { waitUntil: 'networkidle', timeout: 20000 });
    await page.waitForTimeout(800);
    const dest = path.join(OUT_DIR, s.name);
    await page.screenshot({ path: dest, fullPage: true });
    console.log('Saved:', dest);
    await context.close();
  }
  await browser.close();
  console.log('All done.');
})().catch(err => { console.error(err); process.exit(1); });
