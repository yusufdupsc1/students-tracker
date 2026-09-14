import { useEffect, useRef, useState } from 'react'

export function OfflineIndicator() {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  )
  const [showOnline, setShowOnline] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false)
      // Briefly confirm reconnection, then hide
      setShowOnline(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setShowOnline(false), 2500)
    }
    const onOffline = () => {
      if (timer.current) clearTimeout(timer.current)
      setShowOnline(false)
      setIsOffline(true)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  if (!isOffline && !showOnline) return null

  return (
    <div className="fixed top-0 inset-x-0 z-50 flex justify-center p-3 pointer-events-none" role="status">
      <div
        className={`px-4 py-2.5 rounded-full text-sm font-medium shadow-lg backdrop-blur border flex items-center gap-2 ${
          isOffline
            ? 'bg-amber-500 text-white border-amber-600 shadow-amber-500/20'
            : 'bg-emerald-600 text-white border-emerald-700 shadow-emerald-600/20'
        }`}
      >
        <span className={`w-2 h-2 rounded-full ${isOffline ? 'bg-white animate-pulse' : 'bg-white'}`} />
        {isOffline ? 'অফলাইন — ডেটা লোকালি সংরক্ষিত হচ্ছে' : '✓ অনলাইন — সব ঠিক আছে'}
      </div>
    </div>
  )
}
