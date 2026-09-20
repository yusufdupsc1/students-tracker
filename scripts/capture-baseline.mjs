import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'

const ROOT = process.cwd()
const SCREENSHOT_DIR = path.join(ROOT, 'docs', 'qc', 'screenshots')
const METRICS_FILE = path.join(ROOT, 'docs', 'qc', 'baseline-metrics.json')

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
}

const PREVIEW_PORT = 4173
const BASE_URL = `http://localhost:${PREVIEW_PORT}`

async function isServerRunning(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}/`, (res) => {
      resolve(res.statusCode < 500)
    })
    req.on('error', () => resolve(false))
    req.setTimeout(1000, () => {
      req.destroy()
      resolve(false)
    })
  })
}

async function startPreviewServer() {
  const running = await isServerRunning(PREVIEW_PORT)
  if (running) {
    console.log(`[Baseline] Preview server already running on port ${PREVIEW_PORT}`)
    return null
  }

  console.log(`[Baseline] Starting preview server on port ${PREVIEW_PORT}...`)
  const proc = spawn('npx', ['vite', 'preview', '--port', String(PREVIEW_PORT), '--host', '0.0.0.0'], {
    cwd: ROOT,
    stdio: 'pipe',
  })

  // Wait for server to respond
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500))
    if (await isServerRunning(PREVIEW_PORT)) {
      console.log(`[Baseline] Preview server ready at ${BASE_URL}`)
      return proc
    }
  }
  throw new Error('Timed out waiting for preview server to start')
}

async function run() {
  const serverProc = await startPreviewServer()

  const report = {
    timestamp: new Date().toISOString(),
    viewports: {
      '1440': { width: 1440, height: 900 },
      '393': { width: 393, height: 852 },
    },
    screenshots: [],
    deepLinkCheck: {},
    offlineReloadCheck: {},
    consoleAndNetworkIssues: [],
    performanceMetrics: {},
  }

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
  })

  try {
    // -------------------------------------------------------------
    // 1. Capture Screenshots (1440px & 393px)
    // -------------------------------------------------------------
    const targets = [
      { name: 'login', path: '/login', requiresAuth: false },
      { name: 'dashboard', path: '/app/dashboard', requiresAuth: true },
      { name: 'report-card', path: '/app/report-card', requiresAuth: true },
      { name: 'settings', path: '/app/settings', requiresAuth: true },
    ]

    for (const [vpName, vp] of Object.entries(report.viewports)) {
      console.log(`\n[Baseline] Capturing screenshots for ${vpName}px (${vp.width}x${vp.height})...`)
      const context = await browser.newContext({
        viewport: vp,
        userAgent: vpName === '393'
          ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1'
          : undefined,
      })

      const page = await context.newPage()

      // Track console & network
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          report.consoleAndNetworkIssues.push({
            type: 'console-error',
            viewport: vpName,
            text: msg.text(),
            location: msg.location(),
          })
        }
      })
      page.on('pageerror', (err) => {
        report.consoleAndNetworkIssues.push({
          type: 'pageerror',
          viewport: vpName,
          text: err.message,
        })
      })
      page.on('requestfailed', (req) => {
        const failure = req.failure()?.errorText || ''
        if (!failure.includes('ERR_ABORTED')) {
          report.consoleAndNetworkIssues.push({
            type: 'requestfailed',
            viewport: vpName,
            url: req.url(),
            failure,
          })
        }
      })

      // Authenticate if needed
      let authenticated = false
      async function ensureAuth() {
        if (authenticated) return
        await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
        const demoBtn = page.getByRole('button', { name: 'ডেমো দিয়ে প্রবেশ' })
        await demoBtn.waitFor({ state: 'visible', timeout: 10000 })
        await demoBtn.click()
        await page.waitForURL('**/app**', { timeout: 15000 })
        await page.waitForTimeout(1000)
        authenticated = true
      }

      for (const t of targets) {
        if (t.requiresAuth) {
          await ensureAuth()
        }

        console.log(`[Baseline] Visiting ${t.path} (${vpName}px)...`)
        await page.goto(`${BASE_URL}${t.path}`, { waitUntil: 'networkidle' })
        await page.waitForTimeout(1000)

        const filename = `${t.name}-${vpName}.png`
        const filepath = path.join(SCREENSHOT_DIR, filename)
        await page.screenshot({ path: filepath, fullPage: false })
        console.log(`[Baseline] Saved: ${filepath}`)
        report.screenshots.push({
          target: t.name,
          viewport: `${vpName}px`,
          filename,
          filepath: `docs/qc/screenshots/${filename}`,
        })
      }

      await context.close()
    }

    // Capture A4 Print Output for Report Card
    console.log('\n[Baseline] Capturing A4 print layout baseline...')
    const printContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const printPage = await printContext.newPage()
    await printPage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const printDemoBtn = printPage.getByRole('button', { name: 'ডেমো দিয়ে প্রবেশ' })
    await printDemoBtn.waitFor({ state: 'visible', timeout: 10000 })
    await printDemoBtn.click()
    await printPage.waitForURL('**/app**', { timeout: 15000 })
    await printPage.goto(`${BASE_URL}/app/report-card`, { waitUntil: 'networkidle' })
    await printPage.emulateMedia({ media: 'print' })
    const printFile = path.join(SCREENSHOT_DIR, 'report-card-print.png')
    await printPage.screenshot({ path: printFile, fullPage: true })
    console.log(`[Baseline] Saved: ${printFile}`)
    report.screenshots.push({
      target: 'report-card',
      viewport: 'print (A4)',
      filename: 'report-card-print.png',
      filepath: 'docs/qc/screenshots/report-card-print.png',
    })
    await printContext.close()

    // -------------------------------------------------------------
    // 2. Deep-Link to Protected Routes Check
    // -------------------------------------------------------------
    console.log('\n[Baseline] Evaluating deep-link behavior...')
    const deepContext = await browser.newContext({ viewport: report.viewports.desktop })
    const deepPage = await deepContext.newPage()

    const deepRoutes = ['/app/report-card?class=3&roll=5', '/app/settings', '/app/dashboard']
    const deepResults = []

    for (const dRoute of deepRoutes) {
      await deepPage.goto(`${BASE_URL}${dRoute}`, { waitUntil: 'networkidle' })
      // Wait for database initialization splash to settle and router redirect to execute
      await deepPage.waitForURL(/\/login/, { timeout: 6000 }).catch(() => {})
      const finalUrl = deepPage.url()
      const redirectedToLogin = finalUrl.includes('/login')
      const preservedRedirectParam = finalUrl.includes('redirect=') || finalUrl.includes('returnUrl=') || finalUrl.includes('from=')
      deepResults.push({
        requestedRoute: dRoute,
        finalUrl,
        redirectedToLogin,
        preservedRedirectParam,
      })
    }
    report.deepLinkCheck = {
      description: 'Verifies unauthenticated navigation to protected routes',
      results: deepResults,
      finding: deepResults.every(r => r.redirectedToLogin && !r.preservedRedirectParam)
        ? 'Protected routes redirect unauthenticated visitors to /login (after initial IndexedDB boot check), but destination URL and query parameters are lost upon redirect.'
        : 'Deep-link redirect takes longer than initial page load or does not redirect consistently.',
    }
    await deepContext.close()

    // -------------------------------------------------------------
    // 3. Warm-Cache Offline Reload Check (Service Worker)
    // -------------------------------------------------------------
    console.log('\n[Baseline] Evaluating warm-cache offline reload...')
    const pwaContext = await browser.newContext({
      viewport: report.viewports.desktop,
      serviceWorkers: 'allow',
    })
    const pwaPage = await pwaContext.newPage()

    // Step 1: Visit home and login to prime service worker cache
    await pwaPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
    await pwaPage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
    const demoBtn = pwaPage.getByRole('button', { name: 'ডেমো দিয়ে প্রবেশ' })
    await demoBtn.waitFor({ state: 'visible', timeout: 10000 })
    await demoBtn.click()
    await pwaPage.waitForURL('**/app**', { timeout: 15000 })
    await pwaPage.waitForTimeout(2000)

    // Check service worker registration status
    const swRegistration = await pwaPage.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false }
      const reg = await navigator.serviceWorker.getRegistration()
      return {
        supported: true,
        active: !!reg?.active,
        scope: reg?.scope,
      }
    })

    // Step 2: Set browser context offline
    console.log('[Baseline] Simulating network offline mode...')
    await pwaContext.setOffline(true)

    // Step 3: Reload page while offline
    let offlineReloadSuccess = false
    let offlineError = null
    try {
      await pwaPage.reload({ waitUntil: 'domcontentloaded', timeout: 10000 })
      await pwaPage.waitForTimeout(1000)
      const heading = await pwaPage.locator('h1, h2').first().textContent()
      offlineReloadSuccess = !!heading
      console.log(`[Baseline] Offline reload succeeded! Rendered heading: "${heading?.trim()}"`)
    } catch (e) {
      offlineError = e.message
      console.log(`[Baseline] Offline reload error: ${e.message}`)
    }

    report.offlineReloadCheck = {
      serviceWorker: swRegistration,
      offlineReloadSuccess,
      offlineError,
      finding: offlineReloadSuccess
        ? 'Application successfully reloads from Workbox service worker precache while 100% offline.'
        : 'Offline reload failed or service worker was not yet active.',
    }
    await pwaContext.close()

    // -------------------------------------------------------------
    // 4. Performance & Navigation Timings Baseline
    // -------------------------------------------------------------
    console.log('\n[Baseline] Collecting browser performance metrics...')
    const perfContext = await browser.newContext({ viewport: report.viewports.desktop })
    const perfPage = await perfContext.newPage()

    const perfRoutes = ['/', '/login', '/app/dashboard']
    const perfResults = {}

    for (const pRoute of perfRoutes) {
      if (pRoute.startsWith('/app')) {
        await perfPage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
        const btn = perfPage.getByRole('button', { name: 'ডেমো দিয়ে প্রবেশ' })
        await btn.waitFor({ state: 'visible', timeout: 10000 })
        await btn.click()
        await perfPage.waitForURL('**/app**', { timeout: 15000 })
      }

      await perfPage.goto(`${BASE_URL}${pRoute}`, { waitUntil: 'networkidle' })
      const timing = await perfPage.evaluate(() => {
        const [nav] = performance.getEntriesByType('navigation')
        const paints = performance.getEntriesByType('paint')
        const fp = paints.find(p => p.name === 'first-paint')?.startTime || 0
        const fcp = paints.find(p => p.name === 'first-contentful-paint')?.startTime || 0
        return {
          dnsLookup: nav ? nav.domainLookupEnd - nav.domainLookupStart : 0,
          tcpHandshake: nav ? nav.connectEnd - nav.connectStart : 0,
          ttfb: nav ? nav.responseStart - nav.requestStart : 0,
          responseDuration: nav ? nav.responseEnd - nav.responseStart : 0,
          domInteractive: nav ? nav.domInteractive : 0,
          domContentLoaded: nav ? nav.domContentLoadedEventEnd : 0,
          loadComplete: nav ? nav.loadEventEnd : 0,
          firstPaintMs: Math.round(fp),
          firstContentfulPaintMs: Math.round(fcp),
        }
      })
      perfResults[pRoute] = timing
    }
    report.performanceMetrics = perfResults
    await perfContext.close()

  } finally {
    await browser.close()
    if (serverProc) {
      serverProc.kill()
    }
  }

  fs.writeFileSync(METRICS_FILE, JSON.stringify(report, null, 2))
  console.log(`\n[Baseline] Successfully generated baseline metrics report at ${METRICS_FILE}`)
  process.exit(0)
}

run().catch((err) => {
  console.error('[Baseline] Execution error:', err)
  process.exit(1)
})
