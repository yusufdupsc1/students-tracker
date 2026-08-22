import { test, expect } from '@playwright/test'

test.describe('Application smoke tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
  })

  test('homepage loads without errors', async ({ page }) => {
    await expect(page.locator('h1')).toContainText('স্কুলের রেজাল্ট')
    await expect(page.locator('text=বিনামূল্যে শুরু করুন').first()).toBeVisible()
  })

  test('login page loads', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('h1')).toContainText('স্বাগতম')
  })

  test('signup page loads', async ({ page }) => {
    await page.goto('/signup')
    await expect(page.locator('h1')).toContainText('অ্যাকাউন্ট তৈরি')
  })

  test('no console errors on public pages', async ({ page }) => {
    const errors: string[] = []
    page.on('console', msg => {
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
