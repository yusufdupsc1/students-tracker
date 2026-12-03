import { cacheNames } from "workbox-core";
import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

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
const INDEX_URL = "/index.html";
const NETWORK_TIMEOUT_MS = 5000;

// Precache static hashed assets, fonts, icons, and webmanifest.
// index.html is intentionally excluded from precacheAndRoute so navigations
// always use Network-First and never serve stale HTML from precache.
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
  const activeCaches = new Set<string>([cacheNames.precache, HTML_CACHE_NAME]);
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
  // Warm HTML shell first, then skipWaiting() so `registerType: 'autoUpdate'` activates cleanly.
  event.waitUntil(warmHtmlCache().then(() => self.skipWaiting()));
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
