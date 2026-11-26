import { test, expect, type Page } from '@playwright/test'
import { loadDemoData } from './helpers'

async function loginAsUser(page: Page, email = 'admin', password = '19191919') {
  // Sign up first if needed, then log in
  await page.goto('/signup')
  await page.getByLabel('ইমেইল').fill(email)
  await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill(password)
  await page.getByLabel('পূরণ নাম').fill('শিক্ষক')
  await page.getByLabel('स्कूलের নাম').fill('আদর্শ স্কুল')
  await page.getByRole('button', { name: /সাইন আপ করুন/ }).click()
  await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
}

test.describe('Navigation, Deep Links & Security', () => {
  test('direct Report Card URL preserves query params through Login and returns to exact report', async ({ page }) => {
    // Seed synthetic demo data as an authenticated user, then sign out
    await page.goto('/login')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
    await loadDemoData(page)
    await page.evaluate(() => localStorage.removeItem('bejkhonda-session'))

    // 1. Visit protected deep link with class=3, roll=5, term=term2 while unauthenticated
    await page.goto('/app/report-card?class=3&roll=5&term=term2')

    // 2. Verified redirect to /login with encoded returnTo parameter
    await expect(page).toHaveURL(/\/login\?returnTo=/)
    const url = new URL(page.url())
    const returnTo = decodeURIComponent(url.searchParams.get('returnTo') || '')
    expect(returnTo).toContain('/app/report-card?class=3&roll=5&term=term2')

    // 3. Sign in
    await expect(page.getByRole('heading', { name: 'স্বাগতম' })).toBeVisible()
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()

    // 4. Expect browser to return to the exact requested report card URL
    await expect(page).toHaveURL(/\/app\/report-card/, { timeout: 15000 })
    expect(page.url()).toMatch(/class(Id)?=3/)
    expect(page.url()).toContain('roll=5')
    expect(page.url()).toContain('term=term2')

    // 5. Verify the report card renders for Class 3, Roll 5, and Term 2
    await expect(page.locator('.report-card').first()).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('দ্বিতীয় প্রান্তিক মূল্যায়ন')).toBeVisible()
    await expect(page.locator('.report-card').getByText('ফারহান সাদিক', { exact: true })).toBeVisible()
    await expect(page.locator('.report-card').getByText('রোল নম্বর').locator('..').getByText('5')).toBeVisible()
  })

  test('direct Report Card URL with studentId alias preserves student and term', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
    await loadDemoData(page)
    await page.evaluate(() => localStorage.removeItem('bejkhonda-session'))

    // 1. Visit protected deep link with classId=1, studentId=1_1, term=annual
    await page.goto('/app/report-card?classId=1&studentId=1_1&term=annual')
    await expect(page).toHaveURL(/\/login\?returnTo=/)

    // 2. Sign in
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()

    // 3. Settle on report card with classId=1, term=annual
    await expect(page).toHaveURL(/\/app\/report-card/, { timeout: 15000 })
    expect(page.url()).toContain('classId=1')
    expect(page.url()).toContain('term=annual')
    await expect(page.locator('.report-card').first()).toBeVisible({ timeout: 15000 })
    await expect(page.getByText(/বার্ষিক সমন্বিত/)).toBeVisible()
    await expect(page.locator('.report-card').getByText('অরণ্য চৌধুরী', { exact: true })).toBeVisible()
  })

  test('rejects external open redirect injection attempts', async ({ page }) => {
    // 1. Attempt https: open redirect injection
    await page.goto('/login?returnTo=https://evil.com/phish')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
    expect(page.url()).not.toContain('evil.com')

    // 2. Attempt protocol-relative open redirect injection (//)
    await page.goto('/login?returnTo=//attacker.com/steal')
    await page.evaluate(() => localStorage.removeItem('bejkhonda-session'))
    await page.goto('/login?returnTo=//attacker.com/steal')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
    expect(page.url()).not.toContain('attacker.com')

    // 3. Attempt javascript: URI injection
    await page.evaluate(() => localStorage.removeItem('bejkhonda-session'))
    await page.goto('/login?returnTo=javascript:alert(document.domain)')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
  })

  test('student search links directly to exact student report card', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
    await loadDemoData(page)

    // Navigate to Search
    await page.goto('/app/search')
    await expect(page.getByRole('heading', { name: 'অনুসন্ধান' })).toBeVisible()

    // Search for demo student "অরণ্য"
    const searchInput = page.getByLabel('শিক্ষার্থী অনুসন্ধান')
    await searchInput.fill('অরণ্য')
    await expect(page.locator('main').getByText('অরণ্য চৌধুরী').first()).toBeVisible()

    // Click direct report card link
    const reportLink = page.getByRole('link', { name: /ফলাফল কার্ড/ }).first()
    await expect(reportLink).toBeVisible({ timeout: 10000 })
    await reportLink.click()

    // Should arrive directly on report card for that student
    await expect(page).toHaveURL(/\/app\/report-card\?classId=1&studentId=1_1/)
    await expect(page.locator('.report-card').first()).toBeVisible()
    await expect(page.locator('.report-card').getByText('অরণ্য চৌধুরী', { exact: true })).toBeVisible()
  })

  test('mobile bottom navigation More sheet opens, is keyboard accessible, and closes on Escape', async ({ page }) => {
    // Set mobile viewport
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/login')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })

    // Mobile bottom nav must be visible
    const bottomNav = page.locator('nav.app-bottomnav')
    await expect(bottomNav).toBeVisible()

    // Click "আরও" (More) button
    const moreBtn = bottomNav.getByRole('button', { name: /আরও/ })
    await expect(moreBtn).toBeVisible()
    await moreBtn.click()

    // Mobile sheet dialog must open
    const sheetDialog = page.locator('#mobile-more-sheet')
    await expect(sheetDialog).toBeVisible()
    await expect(sheetDialog.getByText('আরও টুলস ও সেটিংস')).toBeVisible()
    await expect(sheetDialog.getByRole('link', { name: 'সেটিংস' })).toBeVisible()

    // Press Escape to dismiss sheet
    await page.keyboard.press('Escape')
    await expect(sheetDialog).toBeHidden()

    // Open again and navigate to Settings
    await moreBtn.click()
    await expect(sheetDialog).toBeVisible()
    await sheetDialog.getByRole('link', { name: 'সেটিংস' }).click()

    // Should navigate to settings and sheet should be closed
    await expect(page).toHaveURL(/\/app\/settings/)
    await expect(sheetDialog).toBeHidden()
  })

  test('unknown routes display useful 404 recovery screen without dead ends', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })

    // Navigate to unknown internal route
    await page.goto('/app/some-unknown-path')
    await expect(page.getByRole('heading', { name: 'পৃষ্ঠাটি পাওয়া যায়নি' })).toBeVisible()

    // Click "ড্যাশবোর্ডে ফিরুন" recovery link
    const dashboardLink = page.getByRole('link', { name: /ড্যাশবোর্ডে ফিরুন/ })
    await expect(dashboardLink).toBeVisible()
    await dashboardLink.click()
    await expect(page).toHaveURL(/\/app/)
  })

  test('no console errors or broken navigation occur during route transitions', async ({ page }) => {
    const consoleErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text()
        // Ignore expected benign network cancellations or service worker offline notifications
        if (!text.includes('ERR_ABORTED')) consoleErrors.push(text)
      }
    })
    page.on('pageerror', (err) => consoleErrors.push(String(err)))

    await page.goto('/login')
    await page.getByLabel('ইমেইল').fill('admin')
    await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill('19191919')
    await page.getByRole('button', { name: /লগইন/ }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })

    const routes = [
      '/app',
      '/app/roster?classId=2',
      '/app/report-card?classId=2&roll=1&term=term1',
      '/app/search',
      '/app/mtr',
      '/app/settings'
    ]

    for (const r of routes) {
      await page.goto(r, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(400)
    }

    expect(consoleErrors).toHaveLength(0)
  })
})
