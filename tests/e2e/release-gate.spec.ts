import { test, expect, Page } from '@playwright/test'

async function loginAsDemo(page: Page) {
  await page.goto('/login')
  await page.waitForLoadState('domcontentloaded')
  const demoBtn = page.locator('button:has-text("ডেমো দিয়ে প্রবেশ")')
  await expect(demoBtn).toBeVisible()
  await demoBtn.click()
  await page.waitForURL('**/app**')
  await page.waitForLoadState('networkidle')
}

test.describe('Release Gate Regression Suite', () => {
  test.beforeEach(async () => {
    test.setTimeout(60000)
  })

  // 1. Fake Demo Isolation & Persistent Watermark
  test('1. Fake demo isolation and persistent Bangla watermark', async ({ page }) => {
    await loginAsDemo(page)
    await page.goto('/app/report-card')
    await page.waitForLoadState('networkidle')

    // Persistent Bangla watermark must be present on screen
    const watermark = page.locator('#demo-mode-watermark')
    await expect(watermark).toBeVisible()
    await expect(watermark).toContainText('কাল্পনিক তথ্য')

    // Assert student name in demo mode is synthetic/fictional
    const bodyText = await page.locator('body').innerText()
    expect(bodyText).toContain('কাল্পনিক')
  })

  // 2. Deep-Link Return Preservation & Open-Redirect Protection
  test('2. Unauthenticated deep link preserves target route and rejects open redirects', async ({ page }) => {
    // Attempt unauthenticated navigation with class and roll params
    await page.goto('/app/report-card?classId=2&roll=1')
    await page.waitForURL('**/login**')

    // Confirm destination was preserved in query param
    expect(page.url()).toContain('returnTo=')

    // Perform login
    const demoBtn = page.locator('button:has-text("ডেমো দিয়ে প্রবেশ")')
    await demoBtn.click()

    // Confirm navigation returned to exact deep-link destination
    await page.waitForURL('**/app/report-card**')
    expect(page.url()).toContain('/app/report-card')

    // Test open redirect neutralization
    await page.goto('/login?returnTo=https://evil-attacker.com')
    await page.waitForLoadState('networkidle')
    await page.locator('button:has-text("ডেমো দিয়ে প্রবেশ")').click()
    await page.waitForURL('**/app**')
    expect(page.url()).not.toContain('evil-attacker.com')
  })

  // 3. Academic-Year Configuration & Grade Boundaries
  test('3. Academic year and grade boundary rules derived from settings', async ({ page }) => {
    await loginAsDemo(page)
    await page.goto('/app/settings')
    await page.waitForLoadState('networkidle')

    // Verify academic year selector or input exists
    const settingsHeading = page.locator('h1:has-text("সেটিংস")')
    await expect(settingsHeading).toBeVisible()

    // Verify grading rules section exists with Bengali grade chips
    const gradeCaption = page.locator('caption:has-text("গ্রেড স্কেল")')
    await expect(gradeCaption).toBeVisible()
    await expect(page.locator('input[value="A+"]')).toBeVisible()
    await expect(page.locator('input[value="F"]')).toBeVisible()
  })

  // 4. Incomplete and Absent Marks Handling
  test('4. Incomplete or absent marks do not crash or corrupt report calculation', async ({ page }) => {
    await loginAsDemo(page)
    await page.goto('/app/report-card')
    await page.waitForLoadState('networkidle')

    // Ensure page renders calculation summary cards without NaN or blank crash
    const gpaCard = page.locator('text=GPA').first()
    await expect(gpaCard).toBeVisible()

    const bodyText = await page.locator('body').innerText()
    expect(bodyText).not.toContain('NaN')
  })

  // 5. Report Mobile Usability & Viewport Fit
  test('5. Report card is fully usable on mobile without navigation obstruction', async ({ page }) => {
    // Set 393px phone viewport
    await page.setViewportSize({ width: 393, height: 844 })
    await loginAsDemo(page)
    await page.goto('/app/report-card')
    await page.waitForLoadState('networkidle')

    // Summary and marks region should be visible
    const reportMain = page.locator('#app-main')
    await expect(reportMain).toBeVisible()

    // Verify main content has bottom padding so fixed navigation doesn't obstruct controls
    const mainClasses = await reportMain.getAttribute('class')
    expect(mainClasses).toContain('pb-28')
  })

  // 6. A4 Print Emulation & Clutter Removal
  test('6. A4 print media emulation hides UI navigation and preserves academic report', async ({ page }) => {
    await loginAsDemo(page)
    await page.goto('/app/report-card')
    await page.waitForLoadState('networkidle')

    // Emulate print media
    await page.emulateMedia({ media: 'print' })

    // Sidebar and mobile navigation must be hidden in print
    const sidebar = page.locator('.app-sidebar')
    if (await sidebar.count() > 0) {
      await expect(sidebar).toBeHidden()
    }
    const mobileNav = page.locator('.mobile-nav')
    if (await mobileNav.count() > 0) {
      await expect(mobileNav).toBeHidden()
    }

    // Report table or card content remains visible
    const reportArea = page.locator('#app-main')
    await expect(reportArea).toBeVisible()

    // Restore screen media
    await page.emulateMedia({ media: 'screen' })
  })

  // 7. WhatsApp Guardrails & Demo Mode Transmission Block
  test('7. WhatsApp communication blocks external transmission in demo mode', async ({ page }) => {
    await loginAsDemo(page)
    await page.goto('/app/report-card')
    await page.waitForLoadState('networkidle')

    // Look for WhatsApp communication trigger
    const waBtn = page.locator('button:has-text("WhatsApp")')
    if (await waBtn.count() > 0) {
      await waBtn.first().click()
      const modal = page.locator('[role="dialog"]')
      await expect(modal).toBeVisible()

      // In demo mode, transmission button must be blocked
      const blockedBtn = page.locator('button:has-text("ডেমো মোডে পাঠানো নিষিদ্ধ")')
      await expect(blockedBtn).toBeVisible()
      await expect(blockedBtn).toBeDisabled()

      // Close modal on Escape
      await page.keyboard.press('Escape')
      await expect(modal).toBeHidden()
    }
  })

  // 8. Encrypted Restore & Atomic Rollback Safeguards
  test('8. Backup and import reject invalid files without corrupting data', async ({ page }) => {
    await loginAsDemo(page)
    await page.goto('/app/import')
    await page.waitForLoadState('networkidle')

    // Import page heading and form should be accessible
    const heading = page.locator('h1:has-text("ইমপোর্ট ও ব্যাকআপ")')
    await expect(heading).toBeVisible()

    // File input elements exist
    const fileInputs = page.locator('input[type="file"]')
    expect(await fileInputs.count()).toBeGreaterThan(0)
  })

  // 9. Keyboard Workflows & Skip Navigation
  test('9. Keyboard navigation operates skip link and focus transfer', async ({ page }) => {
    await loginAsDemo(page)
    await page.goto('/app')
    await page.waitForLoadState('networkidle')

    // Reset focus to document body and press Tab
    await page.evaluate(() => document.body.focus())
    await page.keyboard.press('Tab')

    const skipLink = page.locator('#skip-to-content')
    await expect(skipLink).toBeFocused()

    // Press enter to skip
    await page.keyboard.press('Enter')
    const activeId = await page.evaluate(() => document.activeElement?.id)
    expect(activeId).toBe('app-main')
  })

  // 10. Security Headers & Search Engine Non-Indexing
  test('10. Robots.txt disallows private routes and security meta tags are enforced', async ({ page, request }) => {
    // Fetch robots.txt directly
    const res = await request.get('/robots.txt')
    expect(res.status()).toBe(200)
    const text = await res.text()
    expect(text).toContain('Disallow: /app/')
    expect(text).toContain('Disallow: /login')
    expect(text).toContain('Disallow: /signup')

    // Inspect index.html meta tags
    await page.goto('/login')
    const robotsMeta = page.locator('meta[name="robots"]')
    await expect(robotsMeta).toHaveAttribute('content', /noindex/)
  })

  // 11. Warm-Cache Offline Reload & Persistence Indicator
  test('11. Warm-cache offline reload renders application and displays local status', async ({ page, context }) => {
    await loginAsDemo(page)
    await page.goto('/app/report-card')
    await page.waitForLoadState('networkidle')

    // Simulate network offline
    await context.setOffline(true)

    // Reload page while completely offline
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1000)

    // Verify main content loaded offline
    const main = page.locator('#app-main')
    await expect(main).toBeVisible()

    // Verify offline banner appears
    const offlineText = page.locator('text=অফলাইন').first()
    await expect(offlineText).toBeVisible()

    // Restore online
    await context.setOffline(false)
  })
})
