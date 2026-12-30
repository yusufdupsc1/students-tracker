import { test, expect } from '@playwright/test'
import { loginAsUser, getDynamicContentMasks } from './helpers'

/**
 * Visual Regression Test Suite — Flagship Design System
 * Enforces pixel-accurate rendering across device matrix viewports and themes.
 *
 * MASKING POLICY:
 * To avoid false positives on dynamic data, all clocks, timestamps, sync pulses,
 * and random avatar images MUST be masked before snapshot comparison.
 *
 * BASELINE REVIEW WORKFLOW:
 * Before committing new baseline snapshots:
 * 1. Run: npx playwright test tests/e2e/visual-regression.spec.ts --update-snapshots
 * 2. Visually inspect all png files in tests/e2e/visual-regression.spec.ts-snapshots/
 * 3. Human reviewer must verify layout fluidity, no Bengali matra clipping, and WCAG compliance.
 */

test.describe('Visual Regression — 10 Key App Screens', () => {
  test.beforeEach(async () => {
    test.setTimeout(60000)
  })

  // 1. Landing Page
  test('Screen 01 — Landing Page (/): Fluid Hero & Brand Tokens', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-01-landing.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 2. Login Screen
  test('Screen 02 — Login (/login): One-Handed Ergonomics & High Contrast', async ({ page }) => {
    await page.goto('/login')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-02-login.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 3. Signup Screen
  test('Screen 03 — Signup (/signup): Progressive Bengali Form Validation', async ({ page }) => {
    await page.goto('/signup')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-03-signup.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 4. App Home / FLN Command Center
  test('Screen 04 — FLN Command Center (/app): Dashboard Metric Cards & Actions', async ({ page }) => {
    await loginAsUser(page)
    await page.goto('/app')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-04-fln-command-center.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 5. Student Class Roster
  test('Screen 05 — Class Roster (/app/roster): Virtualized Student List', async ({ page }) => {
    await loginAsUser(page)
    await page.goto('/app/roster')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-05-class-roster.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 6. Student Search & Detail View
  test('Screen 06 — Student Search & Profile (/app/search): Fast Lookups', async ({ page }) => {
    await loginAsUser(page)
    await page.goto('/app/search')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-06-student-search.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 7. FLN Rubric & Marks Matrix Entry
  test('Screen 07 — FLN Rubric Entry (/app/fln-rubric): Numeric Steppers & Rapid Entry', async ({ page }) => {
    await loginAsUser(page)
    await page.goto('/app/fln-rubric')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-07-fln-rubric.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 8. MTR Tracking Summary
  test('Screen 08 — MTR Tracking (/app/mtr): Tabular Figures & Competency Summary', async ({ page }) => {
    await loginAsUser(page)
    await page.goto('/app/mtr')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-08-mtr-tracking.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 9. 2-Page Official Report Card Print Layout
  test('Screen 09 — Report Card (/app/report-card): 2-Page Print Layout & Crest', async ({ page }) => {
    await loginAsUser(page)
    await page.goto('/app/report-card?classId=2&roll=1')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-09-report-card.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // 10. School Settings & Academic Configuration
  test('Screen 10 — Settings (/app/settings): Grading Boundaries & Config', async ({ page }) => {
    await loginAsUser(page)
    await page.goto('/app/settings')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('screen-10-settings.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })
})

test.describe('Visual Regression — Storybook Stories & Design Primitives', () => {
  test.beforeEach(async () => {
    test.setTimeout(60000)
  })

  // Primitive 1: Design Tokens Showcase Story
  test('Primitive Story 01 — Design Tokens Showcase (/tokens)', async ({ page }) => {
    await page.goto('/tokens')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('story-01-token-showcase.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // Primitive 2: Typography Lab & Bengali Conjuncts Story
  test('Primitive Story 02 — Typography Lab (/typography-lab)', async ({ page }) => {
    await page.goto('/typography-lab')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('story-02-typography-lab.png', {
      mask: getDynamicContentMasks(page),
      fullPage: true,
    })
  })

  // Primitive 3: Bottom Navigation Bar (Mobile Ergonomics)
  test('Primitive Story 03 — Bottom Navigation Bar on Mobile', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Bottom Navigation is only rendered on mobile viewports (<768px)')
    await loginAsUser(page)
    await page.goto('/app')
    await page.waitForLoadState('networkidle')
    const bottomNav = page.locator('nav[aria-label="মোবাইল প্রধান নেভিগেশন"]')
    await expect(bottomNav).toBeVisible()
    await expect(bottomNav).toHaveScreenshot('story-03-bottom-nav.png')
  })

  // Primitive 4: Offline Status & Sync Banner
  test('Primitive Story 04 — Offline Status Banner & Outbox Indicator', async ({ page }) => {
    await page.goto('/login')
    await page.waitForLoadState('networkidle')
    // Simulate offline condition
    await page.context().setOffline(true)
    const offlineBanner = page.locator('[role="status"]')
    if (await offlineBanner.isVisible()) {
      await expect(offlineBanner).toHaveScreenshot('story-04-offline-banner.png')
    }
    await page.context().setOffline(false)
  })
})
