import { test, expect } from '@playwright/test'

test.describe('Application smoke tests', () => {
  test('landing page loads with brand and CTA', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('text=বেজখণ্ড ট্র্যাকার')).toBeVisible()
    await expect(page.locator('text=বিনামূল্যে শুরু করুন')).toBeVisible()
  })

  test('login page loads', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('h1')).toContainText('স্বাগতম')
  })

  test('signup page loads', async ({ page }) => {
    await page.goto('/signup')
    await expect(page.locator('h1')).toContainText('অ্যাকাউন্ট তৈরি')
  })

  test('signup → app deep link flow: protected route redirects to login', async ({ page }) => {
    await page.goto('/app')
    await page.waitForURL('**/login', { timeout: 10000 })
  })

  test('no console errors on public pages', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    const pages = ['/', '/login', '/signup']
    for (const route of pages) {
      await page.goto(route)
      await page.waitForTimeout(500)
    }

    expect(errors).toHaveLength(0)
  })
})
