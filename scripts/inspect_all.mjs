import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const outDir = process.env.OUT_DIR || path.join(process.cwd(), 'audit-results');
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

const routes = [
  { name: 'landing', path: '/' },
  { name: 'login', path: '/login' },
  { name: 'signup', path: '/signup' },
  { name: 'app_fln', path: '/app' },
  { name: 'app_dashboard', path: '/app/dashboard' },
  { name: 'app_roster', path: '/app/roster' },
  { name: 'app_report_card', path: '/app/report-card' },
  { name: 'app_mtr', path: '/app/mtr' },
  { name: 'app_search', path: '/app/search' },
  { name: 'app_import', path: '/app/import' },
  { name: 'app_settings', path: '/app/settings' },
  { name: 'app_qr_ids', path: '/app/qr-ids' },
];

const results = [];

async function inspect() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined),
    headless: true,
  });

  for (const vp of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 375, height: 667 },
  ]) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      userAgent: vp.name === 'mobile'
        ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
        : undefined,
    });

    const page = await context.newPage();

    // First visit landing and go to login to login as demo user
    await page.goto('http://localhost:5173/login');
    await page.waitForTimeout(2000);

    try {
      const demoBtn = await page.waitForSelector('button:has-text("ডেমো দিয়ে প্রবেশ")', { timeout: 5000 });
      if (demoBtn) {
        console.log('Clicking demo login button...');
        await demoBtn.click();
        await page.waitForURL('**/app**', { timeout: 8000 });
        await page.waitForTimeout(2000);
        console.log('Successfully logged in! Current URL:', page.url());
      }
    } catch (e) {
      console.log('Login attempt error:', e.message);
    }

    for (const r of routes) {
      console.log(`Inspecting ${r.name} (${vp.name})...`);
      const consoleLogs = [];
      const onConsole = (msg) => {
        if (msg.type() === 'error' || msg.type() === 'warning') {
          consoleLogs.push(`[${msg.type()}] ${msg.text()}`);
        }
      };
      const onPageError = (err) => consoleLogs.push(`[pageerror] ${err.message}`);
      page.on('console', onConsole);
      page.on('pageerror', onPageError);

      await page.goto(`http://localhost:5173${r.path}`);
      await page.waitForTimeout(1500);

      const shotPath = path.join(outDir, `${r.name}_${vp.name}.png`);
      await page.screenshot({ path: shotPath, fullPage: true });

      // Check layout and CSS conflicts
      const metrics = await page.evaluate(() => {
        const body = document.body;
        const html = document.documentElement;
        const scrollWidth = Math.max(body.scrollWidth, html.scrollWidth);
        const clientWidth = html.clientWidth;
        const hasHorizontalScroll = scrollWidth > clientWidth;

        const bodyStyle = window.getComputedStyle(body);
        const bodyBg = bodyStyle.backgroundColor;
        const bodyColor = bodyStyle.color;

        const headers = Array.from(document.querySelectorAll('header')).map((h) => ({
          text: h.innerText.slice(0, 50).replace(/\n/g, ' '),
          classes: h.className,
          bg: window.getComputedStyle(h).backgroundColor,
          color: window.getComputedStyle(h).color,
          top: h.getBoundingClientRect().top,
          height: h.getBoundingClientRect().height,
          position: window.getComputedStyle(h).position,
        }));

        // Search for potential CSS clashes
        const clashes = [];
        
        // Check cards background vs text
        const cards = Array.from(document.querySelectorAll('.glass-card, .fln-card, .card, [class*="bg-white"], [class*="bg-[#0f172a]"]')).slice(0, 20);
        for (const card of cards) {
          const cStyle = window.getComputedStyle(card);
          const cBg = cStyle.backgroundColor;
          const cColor = cStyle.color;
          // check if dark text on dark bg or light text on light bg
          clashes.push({
            el: card.tagName + '.' + card.className.split(' ').slice(0, 3).join('.'),
            bg: cBg,
            color: cColor,
          });
        }

        return {
          hasHorizontalScroll,
          scrollWidth,
          clientWidth,
          bodyBg,
          bodyColor,
          bodyClasses: body.className,
          htmlClasses: html.className,
          headers,
          clashes: clashes.slice(0, 5),
        };
      });

      results.push({
        route: r.path,
        name: r.name,
        viewport: vp.name,
        shotPath,
        metrics,
        consoleLogs,
      });

      page.off('console', onConsole);
      page.off('pageerror', onPageError);
    }

    await context.close();
  }

  await browser.close();

  fs.writeFileSync(
    path.join(outDir, 'inspection_report.json'),
    JSON.stringify(results, null, 2)
  );
  console.log('Inspection complete! Saved to inspection_report.json');
}

inspect().catch((err) => {
  console.error('Inspection error:', err);
  process.exit(1);
});
