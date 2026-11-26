import { test, expect } from '@playwright/test';

test.describe('Bangla Typography & Production Dev-Route Exclusion', () => {
  test('excludes /tokens, /typography-lab, and /dev/* routes in production preview', async ({ page }) => {
    for (const devRoute of ['/tokens', '/typography-lab', '/dev/font-test', '/app/dev/font-test']) {
      await page.goto(devRoute);
      await expect(page).not.toHaveURL(new RegExp(devRoute.replace(/\//g, '\\/')));
    }
  });

  test('renders offline Bengali variable font stack with zero external font CDN calls', async ({ page }) => {
    const externalFontRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com') || url.includes('use.typekit.net')) {
        externalFontRequests.push(url);
      }
    });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'স্বাগতম' })).toBeVisible({ timeout: 15000 });
    expect(externalFontRequests).toEqual([]);

    const computedStyles = await page.evaluate(() => {
      const el = document.querySelector('h1');
      if (!el) return null;
      const style = window.getComputedStyle(el);
      return {
        fontFamily: style.fontFamily,
        letterSpacing: style.letterSpacing,
        textTransform: style.textTransform,
      };
    });

    expect(computedStyles?.fontFamily).toContain('Noto Sans Bengali');
    expect(['0px', 'normal']).toContain(computedStyles?.letterSpacing);
    expect(computedStyles?.textTransform).toBe('none');
  });
});
