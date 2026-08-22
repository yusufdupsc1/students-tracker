/** Persistent storage helpers — ensure IndexedDB survives storage pressure and browser restarts */

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) {
      console.warn('[Storage] navigator.storage.persist not available (non-secure context or old browser)')
      return false
    }
    if (await navigator.storage.persisted()) {
      console.log('[Storage] Persistent storage already granted ✓')
      return true
    }
    const granted = await navigator.storage.persist()
    console.log(`[Storage] Persistent storage ${granted ? 'granted ✓' : 'denied — data may be evicted under pressure'}`)
    if (!granted) {
      // Try to show a subtle hint in console for debugging
      console.warn('[Storage] Tip: User interaction may be required for persistence in some browsers. Data is still saved in IndexedDB but may be cleared under storage pressure.')
    }
    return granted
  } catch (e) {
    console.warn('[Storage] persist() failed', e)
    return false
  }
}

export async function storageStatus(): Promise<{
  usage: number
  quota: number
  persisted: boolean
  usagePercent: number
} | null> {
  try {
    if (!navigator.storage?.estimate) return null
    const est = await navigator.storage.estimate()
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false
    const usage = est.usage ?? 0
    const quota = est.quota ?? 0
    const usagePercent = quota ? Math.round((usage / quota) * 100) : 0
    return { usage, quota, persisted, usagePercent }
  } catch {
    return null
  }
}

// Check if IndexedDB is available and working
export async function checkIndexedDBHealth(): Promise<{ available: boolean; error?: string }> {
  try {
    if (!('indexedDB' in window)) {
      return { available: false, error: 'IndexedDB not available' }
    }
    // Try to open (then delete) a throwaway test DB.
    const dbName = 'bejkhonda-health-check-' + Date.now()
    const test = window.indexedDB.open(dbName, 1)
    await new Promise<void>((resolve, reject) => {
      test.onsuccess = () => {
        test.result.close()
        window.indexedDB.deleteDatabase(dbName)
        resolve()
      }
      test.onerror = () => reject(test.error)
      test.onblocked = () => reject(new Error('blocked'))
    })
    return { available: true }
  } catch (e) {
    return { available: false, error: (e as Error).message }
  }
}
