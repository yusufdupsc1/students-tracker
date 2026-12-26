import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { PreflightFailureScreen } from "./components/templates/PreflightFailureScreen";
import { AuthProvider } from "./contexts/AuthContext";
import "./index.css";
import {
  APP_BOOT_TIMEOUT_MS,
  db,
  openDatabaseSafely,
  type SafeDbOpenResult,
} from "./db/schema";
import { seedDatabase } from "./db/seed";
import {
  clearAppIndexedDB,
  downloadRawRescueBackup,
  runBootPreflight,
} from "./lib/bootPreflight";
import { tryRecoverChunkLoadError } from "./lib/chunkReload";
import { installGlobalErrorHandlers, reportError } from "./lib/errorReporter";
import {
  requestPersistentStorage,
  checkIndexedDBHealth,
} from "./lib/persistence";
import {
  allyFactoryResetIfNeeded,
  clearBrowserCachePreservingData,
} from "./lib/factoryReset";
import { normalizeSchoolId } from "./lib/schoolScope";
import { initPwaInstallCapture } from "./lib/pwaInstall";
import { markSwJustUpdated, notifySwNeedRefresh } from "./lib/swUpdate";

// Install global structured error & unhandledrejection handlers immediately.
installGlobalErrorHandlers();
initPwaInstallCapture();

// Recover automatically (at most once per 30s) when a stale cached index.html
// requests a deleted code-split asset hash after a new Vercel deployment.
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    const payload = event.payload ?? event;
    if (
      tryRecoverChunkLoadError(payload) ||
      tryRecoverChunkLoadError("Failed to fetch dynamically imported module")
    ) {
      event.preventDefault();
    }
  });
}

async function initializeAppCore(): Promise<SafeDbOpenResult> {
  const upgradePromise = allyFactoryResetIfNeeded().catch((err: unknown) => {
    reportError(err, "main.allyFactoryResetIfNeeded");
    return false;
  });
  await Promise.race([upgradePromise, new Promise((r) => setTimeout(r, 1000))]);

  try {
    const dbOpen = await openDatabaseSafely(APP_BOOT_TIMEOUT_MS);
    if (!dbOpen.ok) {
      reportError(
        new Error(dbOpen.error || "IndexedDB safe-open fallback"),
        "main.openDatabaseSafely",
      );
    }

    // Run secondary health probe in the background so it never stalls mobile startup.
    void checkIndexedDBHealth(2000)
      .then((health) => {
        if (!health.available) {
          reportError(
            new Error(health.error || "IndexedDB health warning"),
            "main.checkIndexedDBHealth",
          );
        }
      })
      .catch((err: unknown) => {
        reportError(err, "main.checkIndexedDBHealth");
      });

    void requestPersistentStorage().catch((err: unknown) => {
      reportError(err, "main.requestPersistentStorage");
      return false;
    });

    if (dbOpen.ok || db.isOpen()) {
      // Run seed & normalization without blocking initial UI paint past 1200ms
      const postOpen = (async () => {
        await seedDatabase();
        try {
          await normalizeSchoolId();
        } catch (e) {
          reportError(e, "main.normalizeSchoolId");
        }
      })().catch((e: unknown) => {
        reportError(e, "main.postOpenSeed");
      });
      await Promise.race([
        postOpen,
        new Promise<void>((r) => setTimeout(r, 1200)),
      ]);
    }

    if (dbOpen.ok || db.isOpen()) {
      return { ok: true, timedOut: false, blocked: false };
    }
    return {
      ok: false,
      timedOut: dbOpen.timedOut,
      blocked: dbOpen.blocked,
      error: dbOpen.error || "ডাটাবেস চালু করা যায়নি",
    };
  } catch (e) {
    reportError(e, "main.initializeAppCore");
    return {
      ok: false,
      timedOut: false,
      blocked: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function initializeApp(): Promise<SafeDbOpenResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      initializeAppCore(),
      new Promise<SafeDbOpenResult>((resolve) => {
        timer = setTimeout(() => {
          reportError(
            new Error(`DB init timeout (${APP_BOOT_TIMEOUT_MS}ms)`),
            "main.initializeAppTimeout",
          );
          resolve({
            ok: false,
            timedOut: true,
            blocked: false,
            error: `ডাটাবেস চালু হতে সময়সীমা (${APP_BOOT_TIMEOUT_MS}ms) অতিক্রম করেছে`,
          });
        }, APP_BOOT_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  import("virtual:pwa-register")
    .then(({ registerSW }) => {
      let swRegistration: ServiceWorkerRegistration | undefined;
      let reloadTriggered = false;
      const triggerReloadOnce = () => {
        if (reloadTriggered) return;
        reloadTriggered = true;
        window.location.reload();
      };

      const updateSW = registerSW({
        immediate: true,
        // registerType: 'prompt' — a new SW is waiting. Never auto-apply;
        // SwUpdatePrompt asks the user (deferred during unsaved work).
        onNeedRefresh() {
          notifySwNeedRefresh(() => {
            markSwJustUpdated();
            if ("serviceWorker" in navigator) {
              navigator.serviceWorker.addEventListener(
                "controllerchange",
                triggerReloadOnce,
                { once: true },
              );
              if (swRegistration?.waiting) {
                swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
              } else {
                void navigator.serviceWorker
                  .getRegistration()
                  .then((reg) => {
                    reg?.waiting?.postMessage({ type: "SKIP_WAITING" });
                  })
                  .catch(() => {});
              }
            }
            // Guaranteed fallback reload if controllerchange never fires
            // (e.g. SW already activated in standalone Android PWA).
            setTimeout(triggerReloadOnce, 2500);
            void Promise.resolve(updateSW(true)).catch(() => {
              triggerReloadOnce();
            });
          });
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          swRegistration = registration;
          const SW_MIN_CHECK_INTERVAL_MS = 5 * 60 * 1000;
          let lastCheckMs = Date.now();
          const checkForUpdate = (force = false) => {
            if (!navigator.onLine) return;
            const now = Date.now();
            if (!force && now - lastCheckMs < SW_MIN_CHECK_INTERVAL_MS) return;
            lastCheckMs = now;
            void registration.update().catch((err: unknown) => {
              reportError(err, "sw.update");
            });
          };
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") {
              checkForUpdate(false);
            }
          });
          setInterval(() => checkForUpdate(true), 30 * 60 * 1000);
        },
        onRegisterError(err) {
          reportError(err, "sw.onRegisterError");
        },
      });
    })
    .catch((err: unknown) => {
      reportError(err, "sw.import");
    });
}

async function bootstrapApplication(): Promise<void> {
  const rootEl = document.getElementById("root");
  if (!rootEl) {
    reportError(new Error("Root element #root not found"), "main.bootstrap");
    return;
  }

  const root = ReactDOM.createRoot(rootEl);

  // Boot preflight MUST pass BEFORE rendering the main app or AuthProvider.
  const preflight = await runBootPreflight();
  if (!preflight.ok) {
    // If an older cached Service Worker bundle encounters a newer on-device
    // IndexedDB schema after an update, automatically clear stale caches once
    // (preserving all IndexedDB data) and reload the fresh bundle seamlessly.
    if (preflight.blockingFailure?.code === "PREFLIGHT_UNSUPPORTED_SCHEMA") {
      const healKey = "bdgps-sw-schema-heal-attempted";
      let alreadyAttempted = false;
      try {
        alreadyAttempted = sessionStorage.getItem(healKey) === "1";
      } catch {
        alreadyAttempted = false;
      }
      if (!alreadyAttempted && navigator.onLine !== false) {
        try {
          sessionStorage.setItem(healKey, "1");
        } catch {
          // Ignore sessionStorage restrictions in private mode.
        }
        try {
          await clearBrowserCachePreservingData();
          window.location.reload();
          return;
        } catch (err) {
          reportError(err, "main.autoHealStaleCache");
        }
      }
    }

    root.render(
      <React.StrictMode>
        <PreflightFailureScreen
          report={preflight}
          onRetry={() => window.location.reload()}
          onRefreshAppCache={async () => {
            await clearBrowserCachePreservingData();
          }}
          onDownloadRescueBackup={() => downloadRawRescueBackup()}
          onClearDatabase={() => clearAppIndexedDB()}
        />
      </React.StrictMode>,
    );
    return;
  }

  const initPromise = initializeApp();
  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <AuthProvider dbInitPromise={initPromise}>
          <App initPromise={initPromise} />
        </AuthProvider>
      </BrowserRouter>
    </React.StrictMode>,
  );

  registerServiceWorker();
}

void bootstrapApplication().catch((err: unknown) => {
  reportError(err, "main.bootstrapUnhandled");
});
