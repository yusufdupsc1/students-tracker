import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './contexts/AuthContext'
import './index.css'
import './print.css'
import { seedDatabase } from './db/seed'
import { requestPersistentStorage, checkIndexedDBHealth } from './lib/persistence'
import { applyAutoResetOnVersionChange } from './lib/factoryReset'

// --- Boot: wipe stale local data first (deploy guard), then seed the DB ---
async function initializeApp(): Promise<void> {
  const wasReset = await applyAutoResetOnVersionChange().catch((e) => {
    console.error('[Init] Storage reset check failed', e)
    return false
  })
  if (wasReset) {
    // Local storage was wiped and the page is reloading — do not seed.
    console.log('[Init] Factory reset applied — skipping initialization')
    return
  }

  try {
    const health = await checkIndexedDBHealth()
    if (!health.available) {
      console.error('[Init] IndexedDB not available:', health.error)
    }

    const persistPromise = requestPersistentStorage()
    const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000))
    await Promise.race([persistPromise, timeout])

    const seeded = await seedDatabase()
    console.log(
      seeded
        ? '[Init] Database seeded with default data ✓'
        : '[Init] Database already exists — using persistent data ✓',
    )

    if ('storage' in navigator && 'estimate' in navigator.storage) {
      const est = await navigator.storage.estimate()
      console.log(
        `[Init] Storage: ${((est.usage ?? 0) / 1024 / 1024).toFixed(2)} MB used / ${((est.quota ?? 0) / 1024 / 1024).toFixed(0)} MB quota`,
      )
    }
  } catch (e) {
    console.error('[Init] Failed to initialize app:', e)
  }
}

const initPromise = initializeApp()

const root = document.getElementById('root')
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <App initPromise={initPromise} />
        </AuthProvider>
      </BrowserRouter>
    </React.StrictMode>
  )
} else {
  console.error('Root element not found')
}

window.addEventListener('error', (event) => {
  console.error('Global error:', event.error)
})

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason)
})

if ('serviceWorker' in navigator) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => registerSW({ immediate: true }))
    .catch(() => {})
}
