import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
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
    allowedHosts: ['.e2b.app'],
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    // Allow the sandboxed live-preview proxy host (https://{port}-*.e2b.app)
    allowedHosts: ['.e2b.app'],
  },
  build: {
    rollupOptions: {
      output: {
        // Split heavy/independent vendors so they cache separately and the
        // on-demand chunks (recharts, xlsx) never bloat the initial load.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          // Split heavy, independently-versioned vendors so they cache
          // separately and the on-demand chunks never bloat the initial load.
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
