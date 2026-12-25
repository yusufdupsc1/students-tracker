const CHUNK_RELOAD_STORAGE_KEY = "bgps_chunk_reload_at";
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /loading chunk [\d\w-]+ failed/i,
  /chunkloaderror/i,
  /unable to preload css/i,
];

/**
 * Returns true when an error indicates a stale Vite/SPA code-split chunk hash
 * after a new deployment (e.g. old cached index.html requesting a deleted asset).
 */
export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const parts: string[] = [];
  if (typeof err === "string") {
    parts.push(err);
  } else if (err instanceof Error) {
    parts.push(err.name, err.message);
  } else if (typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.name === "string") parts.push(rec.name);
    if (typeof rec.message === "string") parts.push(rec.message);
    if (typeof rec.userMessage === "string") parts.push(rec.userMessage);
    if (typeof rec.technicalMessage === "string") {
      parts.push(rec.technicalMessage);
    }
  }
  const combined = parts.join(" ");
  return CHUNK_ERROR_PATTERNS.some((re) => re.test(combined));
}

/**
 * Attempts a guarded one-time page reload when a stale chunk error occurs.
 * Returns true if a reload was triggered, or false if already reloaded recently
 * or running in a non-browser environment.
 */
export function tryRecoverChunkLoadError(err: unknown): boolean {
  if (!isChunkLoadError(err)) return false;
  if (typeof window === "undefined") return false;

  try {
    const now = Date.now();
    const lastRaw = window.sessionStorage?.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastMs = lastRaw ? Number(lastRaw) : 0;
    if (Number.isFinite(lastMs) && now - lastMs < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // sessionStorage unavailable (private browsing) — proceed once
  }

  try {
    if ("caches" in window && typeof window.caches?.keys === "function") {
      void window.caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
        .catch(() => {})
        .finally(() => {
          window.location.reload();
        });
      return true;
    }
  } catch {
    // ignore cache API error and reload directly
  }

  window.location.reload();
  return true;
}
