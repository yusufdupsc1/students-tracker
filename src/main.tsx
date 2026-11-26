import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./contexts/AuthContext";
import "./index.css";
import "./print.css";
import {
  db,
  DB_INIT_TIMEOUT_MS,
  openDatabaseSafely,
  type SafeDbOpenResult,
} from "./db/schema";
import { seedDatabase } from "./db/seed";
import {
  requestPersistentStorage,
  checkIndexedDBHealth,
} from "./lib/persistence";
import { allyFactoryResetIfNeeded } from "./lib/factoryReset";
import { normalizeSchoolId } from "./lib/schoolScope";

// Upgrade check (non-destructive: outdated cache cleanup + data healing only) —
// runs before init. Started immediately; no top-level await (ES2020 target).
const upgradePromise = allyFactoryResetIfNeeded().catch(() => false);

// --- Persistent storage & DB initialization ---
async function initializeAppCore(): Promise<SafeDbOpenResult> {
  // Wait for the upgrade check to complete (up to 1s)
  await Promise.race([upgradePromise, new Promise((r) => setTimeout(r, 1000))]);

  try {
    // Open IndexedDB safely first with bounded timeout + versionchange/blocked guards.
    const dbOpen = await openDatabaseSafely(DB_INIT_TIMEOUT_MS);
    if (!dbOpen.ok) {
      console.warn(
        "[Init] IndexedDB safe-open fallback:",
        dbOpen.error || "unavailable",
      );
    }

    // Health check & persistent storage run with short timeouts without blocking seed.
    const health = await checkIndexedDBHealth(2000);
    if (!health.available) {
      console.warn("[Init] IndexedDB health check warning:", health.error);
    }

    void requestPersistentStorage().catch(() => false);

    if (dbOpen.ok || db.isOpen()) {
      await seedDatabase();
      const studentCount = await db.students.count();
      if (studentCount === 0) {
        // Load all real student data from the baked-in spreadsheet (seed.json).
        try {
          const { seedRealData } = await import("./db/seedReal");
          const realSeeded = await seedRealData();
          if (realSeeded) {
            console.log("[Init] Real student data loaded from spreadsheet ✓");
          }
        } catch (e) {
          console.warn("[Init] Real student data load skipped:", e);
        }
      } else {
        console.log("[Init] Database already exists — using persistent data ✓");
      }

      // Heal rows written by older versions that missed the schoolId stamp
      // (without it, pages querying by schoolId see an empty database).
      try {
        await normalizeSchoolId();
      } catch (e) {
        console.warn("[Init] schoolId normalization skipped:", e);
      }
    }

    if ("storage" in navigator && "estimate" in navigator.storage) {
      const est = await navigator.storage.estimate();
      console.log(
        `[Init] Storage: ${((est.usage ?? 0) / 1024 / 1024).toFixed(2)} MB used / ${((est.quota ?? 0) / 1024 / 1024).toFixed(0)} MB quota`,
      );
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
    console.error("[Init] Failed to initialize app:", e);
    return {
      ok: false,
      timedOut: false,
      blocked: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function initializeApp(): Promise<SafeDbOpenResult> {
  // Never allow DB/storage initialization to hang indefinitely on loading screen.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      initializeAppCore(),
      new Promise<SafeDbOpenResult>((resolve) => {
        timer = setTimeout(() => {
          console.warn("[Init] Initialization timeout reached — continuing");
          resolve({
            ok: false,
            timedOut: true,
            blocked: false,
            error: `ডাটাবেস চালু হতে সময়সীমা (${DB_INIT_TIMEOUT_MS}ms) অতিক্রম করেছে`,
          });
        }, DB_INIT_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const initPromise = initializeApp();

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <BrowserRouter
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AuthProvider dbInitPromise={initPromise}>
          <App initPromise={initPromise} />
        </AuthProvider>
      </BrowserRouter>
    </React.StrictMode>,
  );
} else {
  console.error("Root element not found");
}

window.addEventListener("error", (event) => {
  console.error("Global error:", event.error);
});

window.addEventListener("unhandledrejection", (event) => {
  console.error("Unhandled promise rejection:", event.reason);
});

if ("serviceWorker" in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  let reloadingForSwUpdate = false;

  // Automatically reload once when a new Service Worker takes over an active
  // tab so users immediately see the latest deployed UI without manual refresh.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (reloadingForSwUpdate) return;
    reloadingForSwUpdate = true;
    window.location.reload();
  });

  import("virtual:pwa-register")
    .then(({ registerSW }) => {
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          const checkForUpdate = () => {
            if (navigator.onLine) {
              void registration.update().catch(() => {});
            }
          };
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") {
              checkForUpdate();
            }
          });
          setInterval(checkForUpdate, 30 * 60 * 1000);
        },
        onRegisterError(err) {
          console.warn("[SW] Registration failed:", err);
        },
      });
    })
    .catch(() => {});
}
