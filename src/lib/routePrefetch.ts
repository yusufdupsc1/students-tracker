/**
 * Route-level dynamic chunk prefetching for instant desktop/mobile navigation.
 * Warms lazy page modules on sidebar hover/focus and during browser idle time
 * without inflating the initial route JS bundle.
 */

const prefetched = new Set<string>();

const ROUTE_LOADERS: Readonly<Record<string, () => Promise<unknown>>> = {
  "/app": () => import("../pages/Dashboard"),
  "/app/dashboard": () => import("../pages/Dashboard"),
  "/app/attendance": () => import("../pages/DailyAttendance"),
  "/app/data-entry": () => import("../pages/DataEntryConsole"),
  "/app/report-card": () => import("../pages/ReportCard"),
  "/app/roster": () => import("../pages/ClassRoster"),
  "/app/promotion": () => import("../pages/PromotionCenter"),
  "/app/search": () => import("../pages/StudentSearch"),
  "/app/fln": () => import("../pages/FLNCommandCenter"),
  "/app/fln-entry": () => import("../pages/FLNRubricEntry"),
  "/app/skill-gap": () => import("../pages/SkillGapHeatmap"),
  "/app/mtr": () => import("../pages/MtrTracking"),
  "/app/qr-ids": () => import("../pages/QrIds"),
  "/app/stipend-return": () => import("../pages/StipendReturn"),
  "/app/import": () => import("../pages/Import"),
  "/app/settings": () => import("../pages/Settings"),
  "/app/admin": () => import("../pages/AdminDashboard"),
};

const CORE_PREFETCH_ROUTES = [
  "/app/dashboard",
  "/app/attendance",
  "/app/data-entry",
  "/app/report-card",
  "/app/roster",
  "/app/search",
  "/app/admin",
] as const;

let coreWarmScheduled = false;

export function prefetchRoute(to: string): void {
  const normalized = to.split("?")[0] ?? to;
  if (prefetched.has(normalized)) return;
  const loader = ROUTE_LOADERS[normalized];
  if (!loader) return;
  prefetched.add(normalized);
  void loader().catch(() => {
    // Allow retry if offline/transient failure occurred during speculative prefetch
    prefetched.delete(normalized);
  });
}

export function scheduleCoreRoutePrefetch(): void {
  if (coreWarmScheduled || typeof window === "undefined") return;
  coreWarmScheduled = true;

  const run = () => {
    for (const route of CORE_PREFETCH_ROUTES) {
      prefetchRoute(route);
    }
  };

  const w = window as Window & {
    requestIdleCallback?: (
      cb: () => void,
      opts?: { timeout: number },
    ) => number;
  };
  if (typeof w.requestIdleCallback === "function") {
    w.requestIdleCallback(run, { timeout: 2500 });
  } else {
    globalThis.setTimeout(run, 1200);
  }
}
