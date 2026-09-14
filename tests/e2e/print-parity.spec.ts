import { test, expect } from '@playwright/test'

/**
 * Authenticated flow + print parity, fully offline in a real browser:
 * signup → FLN dashboard (real seeded data) → roster → report card →
 * print-media assertions (controls hidden, card visible).
 *
 * The app seeds 106 students from the baked spreadsheet on first boot, so
 * no external fixtures are needed — IndexedDB is the fixture.
 */
test.describe('Signup flow + print parity', () => {
  test.beforeEach(async ({ page }) => {
    const email = `e2e-${Date.now()}@example.edu.bd`
    await page.goto('/signup')
    await page.getByPlaceholder('বেজখণ্ড সঃ প্রাঃ বিদ্যালয়').fill('E2E Test School')
    await page.getByPlaceholder('মোঃ কামরুল হাসান').fill('E2E Teacher')
    await page.getByPlaceholder('admin@school.edu.bd').fill(email)
    await page.getByPlaceholder('কমপক্ষে ৬ অক্ষর').fill('e2e-pass-123')
    await page.getByRole('button', { name: 'অ্যাকাউন্ট তৈরি' }).click()
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 })
  })

  test('FLN dashboard shows real seeded data', async ({ page }) => {
    // Scope to the h2: the header h1 shows the same fallback text until the
    // school row loads, so an unscoped text locator is a strict violation.
    await expect(page.locator('h2', { hasText: 'FLN COMMAND CENTER' })).toBeVisible({ timeout: 15000 })
    // Seeded roster is visible through the schoolId-filtered queries
    await expect(page.getByText('মোট').first()).toBeVisible()
  })

  test('roster renders seeded students (no infinite loading)', async ({ page }) => {
    await page.goto('/app/roster')
    await expect(page.getByRole('heading', { name: 'শ্রেণি তালিকা' })).toBeVisible({ timeout: 15000 })
    // First class has 35 seeded students; the table/cards must render, not hang on "loading"
    await expect(page.getByText(/মোট শিক্ষার্থী/)).toBeVisible({ timeout: 15000 })
  })

  test('report card renders and print CSS hides controls', async ({ page }) => {
    await page.goto('/app/report-card')
    await expect(page.locator('.report-card').first()).toBeVisible({ timeout: 15000 })

    // Screen: controls visible
    await expect(page.getByRole('button', { name: 'প্রিন্ট করুন' })).toBeVisible()

    // Print: controls + app chrome hidden, card still visible
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByRole('button', { name: 'প্রিন্ট করুন' })).toBeHidden()
    await expect(page.locator('.report-card').first()).toBeVisible()
    await page.emulateMedia({ media: 'screen' })
  })

  test('logout returns to login', async ({ page }) => {
    // Desktop sidebar user menu (desktop + mobile menus both live in the DOM,
    // so scope to the sidebar for single-match selectors).
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/app/roster')
    await expect(page.getByRole('heading', { name: 'শ্রেণি তালিকা' })).toBeVisible({ timeout: 15000 })
    const sidebar = page.locator('aside')
    await sidebar.getByRole('button', { name: 'ব্যবহারকারী মেনু' }).click()
    await sidebar.getByRole('button', { name: 'লগআউট' }).click()
    await expect(page).toHaveURL(/\/login/)
  })
})
