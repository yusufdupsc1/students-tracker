import { useEffect, useState } from "react";

/**
 * Returns `true` after `timeoutMs` so pages querying IndexedDB never stay
 * stuck indefinitely on a "লোড হচ্ছে…" screen if IndexedDB is blocked or fails.
 */
export function useDbFallbackTimeout(timeoutMs = 2500): boolean {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), timeoutMs);
    return () => clearTimeout(timer);
  }, [timeoutMs]);

  return timedOut;
}
