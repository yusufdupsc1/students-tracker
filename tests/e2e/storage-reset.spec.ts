import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')) as {
  version: string
}

test.describe('Deploy-time storage reset', () => {
  test('wipes stale local data when the deployed version has changed', async ({ page }) => {
    // Arrive like a browser coming from the previous deploy.
    await page.goto('/')
    await page.evaluate(() => {
      localStorage.setItem('bejkhonda-app-version', '0.0.1-stale')
      localStorage.setItem('bejkhonda-session', '{"id":"u1","email":"old@school.dev"}')
      localStorage.setItem('sb-legacy-token', 'supabase-era')
    })

    // Reload with the stale storage in place — the boot guard must wipe it.
    await page.reload()

    // Wait until the reset finished and the new version got stamped.
    await page.waitForFunction(
      (version) => localStorage.getItem('bejkhonda-app-version') === version,
      pkg.version,
      { timeout: 15000 },
    )

    const state = await page.evaluate(() => ({
      session: localStorage.getItem('bejkhonda-session'),
      legacy: localStorage.getItem('sb-legacy-token'),
      version: localStorage.getItem('bejkhonda-app-version'),
    }))

    expect(state.version).toBe(pkg.version)
    expect(state.session).toBeNull()
    expect(state.legacy).toBeNull()

    // The app must boot cleanly after the wipe.
    await expect(page.locator('h1')).toContainText('বেজখণ্ড')
  })

  test('keeps data untouched when the version is unchanged', async ({ page }) => {
    await page.goto('/')
    await page.evaluate((version) => {
      localStorage.setItem('bejkhonda-app-version', version)
      localStorage.setItem('bejkhonda-recent-searches', '["keep-me"]')
    }, pkg.version)

    await page.reload()
    await page.waitForLoadState('networkidle')

    const kept = await page.evaluate(() => localStorage.getItem('bejkhonda-recent-searches'))
    expect(kept).toBe('["keep-me"]')
  })
})
