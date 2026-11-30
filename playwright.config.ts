import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

/**
 * Playwright E2E & Visual Regression Device Matrix
 * Enforces the Flagship Design Constitution across:
 * - Viewport widths (360px mobile, 393px iOS, 768px tablet, 1280px desktop)
 * - Device Pixel Ratio (DPR 1x, 2x, 3x)
 * - Touch vs mouse pointer ergonomics
 * - Color schemes (Light mode, Dark mode, Forced colors)
 * - Accessibility preferences (Reduced motion, 200% zoom scaling)
 * - Locales (bn-BD Bengali primary, en-US English fallback)
 */
export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: ['**/visual-regression.spec.ts'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['json', { outputFile: 'test-results/test-results.json' }],
  ],
  expect: {
    // Visual regression tolerance budget: strict 1% pixel ratio limit
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      threshold: 0.2,
      animations: 'disabled',
    },
  },
  use: {
    baseURL: 'http://localhost:4173',
    trace: process.env.CI ? 'retain-on-failure' : 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'off',
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH ||
        (process.env.CI
          ? undefined
          : existsSync('/usr/bin/chromium')
            ? '/usr/bin/chromium'
            : existsSync('/usr/lib/chromium/chromium')
              ? '/usr/lib/chromium/chromium'
              : undefined),
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-crash-reporter'],
    },
  },
  projects: [
    // 1. Mobile Android 360 (Ultra low-end baseline, Symphony / Walton / Redmi Go)
    {
      name: 'mobile-android-360-light',
      use: {
        viewport: { width: 360, height: 640 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'light',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },
    {
      name: 'mobile-android-360-dark',
      use: {
        viewport: { width: 360, height: 640 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'dark',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 2. Mobile Android 412 (Modern Pixel / Samsung mid-range baseline)
    {
      name: 'mobile-android-412-light',
      use: {
        viewport: { width: 412, height: 915 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'light',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 3. Mobile iOS 393 (Modern iPhone 14/15/16 viewport with notch/dynamic island safe areas)
    {
      name: 'mobile-ios-393-light',
      use: {
        viewport: { width: 393, height: 852 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'light',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 3. Tablet 768 (School tablet / iPad mini portrait)
    {
      name: 'tablet-768-light',
      use: {
        viewport: { width: 768, height: 1024 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'light',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 4. Desktop 1280 (Primary teacher workstation / classroom laptop)
    {
      name: 'desktop-1280-light',
      use: {
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        isMobile: false,
        hasTouch: false,
        colorScheme: 'light',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },
    {
      name: 'desktop-1280-dark',
      use: {
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        isMobile: false,
        hasTouch: false,
        colorScheme: 'dark',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 5. Accessibility — Prefers Reduced Motion
    {
      name: 'accessibility-reduced-motion',
      use: {
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 6. Accessibility — Windows High Contrast / Forced Colors
    {
      name: 'accessibility-forced-colors',
      use: {
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        forcedColors: 'active',
        colorScheme: 'dark',
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 7. Accessibility — 200% Zoom (WCAG 1.4.4 & 1.4.10 Reflow at 320 CSS px / 640px DPR2)
    {
      name: 'accessibility-zoom-200',
      use: {
        viewport: { width: 640, height: 400 },
        deviceScaleFactor: 2,
        locale: 'bn-BD',
        timezoneId: 'Asia/Dhaka',
      },
    },

    // 8. Internationalization / English Fallback
    {
      name: 'locale-en',
      use: {
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        locale: 'en-US',
      },
    },
  ],
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
  },
})
