import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Injected as __APP_VERSION__ so the storage-reset guard (src/lib/factoryReset.ts)
// always tracks package.json — bump the package version and every browser wipes
// stale local data on the next Vercel deploy. No second constant to forget.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*', 'fonts/*', 'favicon.ico', 'favicon.svg'],
      manifest: {
        name: 'Bejkhonda School',
        short_name: 'বেজখণ্ড',
        description: 'Offline student result, MTR and QR tracking for Bejkhonda School',
        version: '2.0.0',
        theme_color: '#811B22',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' },
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,woff,ttf,png,svg,ico}'],
        navigateFallback: 'index.html',
        skipWaiting: true,
        clientsClaim: true
      },
      devOptions: {
        enabled: false
      }
    })
  ],
  preview: {
    port: 4173,
    host: '0.0.0.0',
    strictPort: true,
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
  },
  build: {
    rollupOptions: {
      output: {
        // Split heavy/independent vendors so they cache separately and the
        // on-demand chunks (recharts, xlsx) never bloat the initial load.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('recharts') || id.includes('/d3-') || id.includes('victory-vendor'))
            return 'recharts'
          if (id.includes('xlsx') || id.includes('codepage')) return 'xlsx'
          if (id.includes('qrcode')) return 'qrcode'
          if (id.includes('dexie')) return 'dexie'
          return 'vendor'
        }
      }
    }
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{js,ts}'],
    setupFiles: ['src/test/setup.ts'],
  }
})
