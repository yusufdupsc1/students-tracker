import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./contexts/AuthContext";
import "./index.css";
import "./print.css";
import { db } from "./db/schema";
import { seedDatabase } from "./db/seed";
import {
  requestPersistentStorage,
  checkIndexedDBHealth,
} from "./lib/persistence";
import { allyFactoryResetIfNeeded } from "./lib/factoryReset";
import { normalizeSchoolId } from "./lib/schoolScope";

// Upgrade check (non-destructive: cache refresh + data healing only) — runs
// before init. Started immediately; no top-level await (ES2020 target).
const upgradePromise = allyFactoryResetIfNeeded().catch(() => false);

// --- Persistent storage & DB initialization ---
async function initializeApp() {
  // Wait for the upgrade check to complete (up to 1s)
  await Promise.race([upgradePromise, new Promise((r) => setTimeout(r, 1000))]);

  try {
    const health = await checkIndexedDBHealth();
    if (!health.available) {
      console.error("[Init] IndexedDB not available:", health.error);
    }

    const persistPromise = requestPersistentStorage();
    const timeout = new Promise<boolean>((resolve) =>
      setTimeout(() => resolve(false), 3000),
    );
    await Promise.race([persistPromise, timeout]);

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

    if ("storage" in navigator && "estimate" in navigator.storage) {
      const est = await navigator.storage.estimate();
      console.log(
        `[Init] Storage: ${((est.usage ?? 0) / 1024 / 1024).toFixed(2)} MB used / ${((est.quota ?? 0) / 1024 / 1024).toFixed(0)} MB quota`,
      );
    }
  } catch (e) {
    console.error("[Init] Failed to initialize app:", e);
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
        <AuthProvider>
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
  import("virtual:pwa-register")
    .then(({ registerSW }) => registerSW({ immediate: true }))
    .catch(() => {});
}
