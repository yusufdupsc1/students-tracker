import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')) as {
  version: string
}

test.describe('Deploy-time storage reset', () => {
  test('wipes stale local data when the deployed version has changed', async ({ page }) => {
    // Count page boots with a cookie — the reset wipes storage but not cookies,
    // so it lets us deterministically wait for the post-reset boot.
    await page.addInitScript(() => {
      const match = document.cookie.match(/bootcount=(\d+)/)
      const next = (match ? Number(match[1]) : 0) + 1
      document.cookie = `bootcount=${next}; path=/`
    })

    // Arrive like a browser coming from the previous deploy (boot 1).
    await page.goto('/')
    await page.evaluate(() => {
      localStorage.setItem('bejkhonda-app-version', '0.0.1-stale')
      localStorage.setItem('bejkhonda-session', '{"id":"u1","email":"old@school.dev"}')
      localStorage.setItem('sb-legacy-token', 'supabase-era')
    })

    // Boot 2 detects the version change, wipes everything and reloads (boot 3).
    await page.reload()

    await page.waitForFunction(
      () => {
        const match = document.cookie.match(/bootcount=(\d+)/)
        return !!match && Number(match[1]) >= 3
      },
      undefined,
      { timeout: 20000 },
    )

    const state = await page.evaluate(() => ({
      version: localStorage.getItem('bejkhonda-app-version'),
      session: localStorage.getItem('bejkhonda-session'),
      legacy: localStorage.getItem('sb-legacy-token'),
    }))

    expect(state.version).toBe(pkg.version)
    expect(state.session).toBeNull()
    expect(state.legacy).toBeNull()

    // The app must boot cleanly after the wipe.
    await expect(page.locator('h1')).toContainText('স্কুলের রেজাল্ট')
  })

  test('keeps data untouched when the version is unchanged', async ({ page }) => {
    await page.goto('/')
    await page.evaluate((version) => {
      localStorage.setItem('bejkhonda-app-version', version)
      localStorage.setItem('bejkhonda-recent-searches', '["keep-me"]')
    }, pkg.version)

    await page.reload()
    await expect(page.locator('h1')).toContainText('স্কুলের রেজাল্ট')

    const kept = await page.evaluate(() => localStorage.getItem('bejkhonda-recent-searches'))
    expect(kept).toBe('["keep-me"]')
  })
})
