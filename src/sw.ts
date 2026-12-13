import { cacheNames, type WorkboxPlugin } from "workbox-core";
import { ExpirationPlugin } from "workbox-expiration";
import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching";
import { registerRoute, NavigationRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import { CacheableResponsePlugin } from "workbox-cacheable-response";

interface PrecacheEntry {
  url: string;
  revision: string | null;
}

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWFetchEvent extends Event {
  request: Request;
  respondWith(response: Promise<Response> | Response): void;
}

interface SWMessageEvent extends Event {
  data?: { type?: string } | null;
}

interface SWClients {
  claim(): Promise<void>;
}

interface SWGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  clients: SWClients;
  skipWaiting(): Promise<void>;
  addEventListener(
    type: "install",
    listener: (event: SWExtendableEvent) => void,
  ): void;
  addEventListener(
    type: "activate",
    listener: (event: SWExtendableEvent) => void,
  ): void;
  addEventListener(
    type: "fetch",
    listener: (event: SWFetchEvent) => void,
  ): void;
  addEventListener(
    type: "message",
    listener: (event: SWMessageEvent) => void,
  ): void;
}

declare const self: SWGlobalScope;

const HTML_CACHE_NAME = "bejkhonda-html-v1";
const RUNTIME_CACHE_NAME = "bejkhonda-runtime-v1";
const INDEX_URL = "/index.html";
const NETWORK_TIMEOUT_MS = 5000;

// Precache contains only the app shell (HTML + webmanifest + icons — see
// injectManifest globPatterns in vite.config.ts). Hashed JS/CSS/font chunks
// are immutable and runtime-cached below on first use.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

async function warmHtmlCache(): Promise<void> {
  try {
    const response = await fetch(new Request(INDEX_URL, { cache: "reload" }));
    if (response.ok) {
      const cache = await caches.open(HTML_CACHE_NAME);
      await cache.put(INDEX_URL, response.clone());
    }
  } catch (err) {
    // Offline or transient network error during install — non-fatal.
    console.warn("[SW] warmHtmlCache skipped:", err);
  }
}

async function cleanupLegacyCaches(): Promise<void> {
  const activeCaches = new Set<string>([
    cacheNames.precache,
    HTML_CACHE_NAME,
    RUNTIME_CACHE_NAME,
  ]);
  const keys = await caches.keys();
  await Promise.all(
    keys.map((key) => {
      if (!activeCaches.has(key)) {
        return caches.delete(key);
      }
      return Promise.resolve(false);
    }),
  );
}

async function fetchWithTimeout(request: Request): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function networkFirstHtml(request: Request): Promise<Response> {
  try {
    const networkResponse = await fetchWithTimeout(request);
    if (networkResponse && networkResponse.ok) {
      const contentType = networkResponse.headers.get("content-type") ?? "";
      if (contentType.includes("text/html") || contentType === "") {
        const cache = await caches.open(HTML_CACHE_NAME);
        await cache.put(INDEX_URL, networkResponse.clone());
      }
      return networkResponse;
    }
    if (networkResponse && networkResponse.status < 500) {
      return networkResponse;
    }
  } catch (err) {
    // Network unreachable or timed out — fall back to cached HTML below.
    console.warn("[SW] networkFirstHtml falling back to cache:", err);
  }

  const htmlCache = await caches.open(HTML_CACHE_NAME);
  const cached =
    (await htmlCache.match(INDEX_URL)) ?? (await caches.match(INDEX_URL));
  if (cached) {
    return cached;
  }

  return new Response(
    '<!doctype html><html lang="bn"><meta charset="utf-8"><title>অফলাইন</title><body style="font-family:sans-serif;padding:2rem;text-align:center"><h1>অফলাইন</h1><p>ইন্টারনেট সংযোগ নেই এবং ক্যাশে HTML পাওয়া যায়নি।</p></body></html>',
    {
      status: 503,
      statusText: "Service Unavailable",
      headers: { "Content-Type": "text/html; charset=utf-8" },
    },
  );
}

self.addEventListener("install", (event) => {
  // registerType: 'prompt' — do NOT skipWaiting here. The new SW waits
  // until the user confirms the update (SKIP_WAITING message below), so a
  // deploy never swaps hashed chunks under an in-progress entry session.
  event.waitUntil(warmHtmlCache());
});

self.addEventListener("activate", (event) => {
  // Clean up outdated Cache Storage buckets while leaving IndexedDB completely untouched.
  event.waitUntil(
    Promise.all([cleanupLegacyCaches(), self.clients.claim()]).then(
      () => undefined,
    ),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});

// Network-First for all SPA navigation requests (always fetches latest HTML when online,
// falls back to cached /index.html when offline).
registerRoute(new NavigationRoute(({ request }) => networkFirstHtml(request)));

// Also handle direct requests to /index.html with Network-First.
registerRoute(
  ({ url, request }) =>
    request.method === "GET" &&
    (url.pathname === INDEX_URL || url.pathname === "/"),
  ({ request }) => networkFirstHtml(request),
);

// Runtime-cache hashed static assets (JS/CSS chunks, fonts, images) on
// first use. Filenames contain content hashes, so CacheFirst is safe:
// a new deploy gets new filenames and never serves a stale chunk.
registerRoute(
  ({ request }) =>
    request.method === "GET" &&
    request.mode !== "navigate" &&
    ["script", "style", "font", "image", "worker"].includes(
      request.destination,
    ),
  new CacheFirst({
    cacheName: RUNTIME_CACHE_NAME,
    // Workbox plugin types predate exactOptionalPropertyTypes; the runtime
    // shapes are compatible, so narrow through unknown at this boundary.
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }) as unknown as WorkboxPlugin,
      new ExpirationPlugin({
        maxEntries: 300,
        maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
        purgeOnQuotaError: true,
      }) as unknown as WorkboxPlugin,
    ],
  }),
);
