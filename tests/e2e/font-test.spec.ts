import { test, expect } from '@playwright/test';

test.describe('Bangla Typography & Conjunct Verification (/app/dev/font-test)', () => {
  test('renders font-test page with all 43 conjuncts and offline variable font stack', async ({ page }) => {
    // Monitor network to ensure zero external font CDN calls
    const externalFontRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com') || url.includes('use.typekit.net')) {
        externalFontRequests.push(url);
      }
    });

    await page.goto('/dev/font-test');
    await expect(page.locator('h1')).toContainText('Bangla Conjunct (যুক্তাক্ষর) Verification Lab', { timeout: 15000 });

    // Verify zero external font requests occurred
    expect(externalFontRequests).toEqual([]);

    // Verify the 43 complex conjuncts are present in the DOM
    const testConjuncts = [
      'ক্ষ', 'ক্ত', 'ক্র', 'ক্ল', 'ক্ষ্ম', 'ঙ্ক', 'ঙ্গ', 'ঙ্ক্ষ', 'চ্ছ', 'জ্ঞ',
      'ঞ্চ', 'ত্র', 'ত্ত', 'ত্ত্ব', 'ত্থ', 'দ্ধ', 'দ্ভ', 'ন্ত', 'ন্ত্র', 'ন্দ',
      'ন্দ্র', 'ন্ধ', 'প্র', 'ব্দ', 'ব্ধ', 'ভ্র', 'ম্ব', 'ম্ভ', 'ম্র', 'র‍্য',
      'শ্র', 'শ্চ', 'ষ্ট', 'স্ক', 'স্ক্র', 'স্ত', 'স্ত্র', 'স্ব', 'হ্ম', 'হ্ন',
      'হ্ল', '্য', '্র'
    ];

    for (const conjunct of testConjuncts) {
      await expect(page.getByText(conjunct).first()).toBeVisible();
    }

    // Verify Bengali Stress Words
    const testWords = [
      'বাংলাদেশ', 'বিদ্যালয়', 'শিক্ষার্থী', 'প্রতিষ্ঠান', 'রাষ্ট্রীয়',
      'উজ্জ্বল', 'সংস্কৃতি', 'বিজ্ঞান', 'মুদ্রণ', 'কর্ম্ম'
    ];

    for (const word of testWords) {
      await expect(page.getByText(word).first()).toBeVisible();
    }

    // Verify Mixed Script string
    await expect(page.getByText('Order #1042 - মোট ৳১,২৫০ - অর্ডার সফল হয়েছে').first()).toBeVisible();

    // Verify interactive modal dialog
    await page.getByRole('button', { name: 'মডাল ডায়ালগ টেস্ট' }).click();
    await expect(page.getByText('মডাল ডায়ালগে যুক্তাক্ষর যাচাইকরণ')).toBeVisible();
    await page.getByRole('button', { name: 'বন্ধ করুন (Close)' }).click();
    await expect(page.getByText('মডাল ডায়ালগে যুক্তাক্ষর যাচাইকরণ')).toBeHidden();

    // Verify computed typography properties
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

  test('accessible directly under /app/dev/font-test route', async ({ page }) => {
    await page.goto('/app/dev/font-test');
    await expect(page.locator('h1')).toContainText('Bangla Conjunct (যুক্তাক্ষর) Verification Lab', { timeout: 15000 });
    await expect(page.getByText('100% Unsplit Variable WOFF2')).toBeVisible();
  });
});
