import { useLiveQuery } from "dexie-react-hooks";
import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import ErrorBoundary, {
  RouteErrorBoundary,
} from "./components/organisms/ErrorBoundary";
import { OfflineStatusBanner } from "./components/organisms/OfflineStatusBanner";
import { SwUpdatePrompt } from "./components/organisms/SwUpdatePrompt";
import PageLoader from "./components/atoms/PageLoader";
import { ProtectedRoute } from "./components/organisms/ProtectedRoute";
import { ToastProvider } from "./contexts/ToastContext";
import { APP_BOOT_TIMEOUT_MS, db, type SafeDbOpenResult } from "./db/schema";
import { tryRecoverChunkLoadError } from "./lib/chunkReload";
import type { SyncStatusModalProps } from "./components/organisms/SyncStatusModal";
import { useSyncStatus } from "./hooks/useSyncStatus";

const Layout = lazy(
  safeLazyImport(() => import("./components/templates/AppShellTemplate")),
);
const SyncStatusModal = lazy(
  safeLazyImport<SyncStatusModalProps>(() =>
    import("./components/organisms/SyncStatusModal").then((m) => ({
      default: m.SyncStatusModal,
    })),
  ),
);

function SyncedOfflineBanner() {
  const sync = useSyncStatus({ startWorker: true });
  const [modalOpen, setModalOpen] = useState(false);
  const rawPending = sync.counts.pending + sync.counts.inflight;
  // Local-first hysteresis: fast Supabase live pushes (80-400ms) never flash a
  // yellow pending banner. Only surface pending telemetry if un-drained >= 2.5s.
  const [stalledPendingCount, setStalledPendingCount] = useState(0);

  useEffect(() => {
    if (rawPending === 0) {
      setStalledPendingCount(0);
      return;
    }
    const timer = setTimeout(() => {
      setStalledPendingCount(rawPending);
    }, 2500);
    return () => clearTimeout(timer);
  }, [rawPending]);

  return (
    <>
      <div className="fixed top-2 inset-x-0 z-50 pointer-events-none flex justify-center px-3 no-print">
        <div className="pointer-events-auto w-full max-w-2xl rounded-xl overflow-hidden shadow-lg empty:hidden">
          <OfflineStatusBanner
            syncConfigured={sync.runtime.configured}
            pendingOutboxCount={stalledPendingCount}
            failedOutboxCount={sync.counts.failed}
            deadLetterCount={sync.counts.dead}
            conflictCount={sync.conflicts.length}
            errorMessage={sync.runtime.lastSyncError}
            onRetrySync={() => {
              void sync.retryNow();
            }}
            onInspectDetails={() => setModalOpen(true)}
          />
        </div>
      </div>
      {modalOpen && (
        <Suspense fallback={null}>
          <SyncStatusModal
            isOpen={modalOpen}
            onClose={() => setModalOpen(false)}
            status={sync.status}
            canSyncPush={sync.canSyncPush}
            counts={sync.counts}
            runtime={sync.runtime}
            deadItems={sync.deadItems}
            conflicts={sync.conflicts}
            onRetrySync={sync.retryNow}
            onBackfillLocal={sync.backfillLocalToCloud}
            onReplayDead={sync.replayDead}
            onExportDeadJson={sync.exportDeadJson}
            onResolveConflict={sync.resolveConflict}
          />
        </Suspense>
      )}
    </>
  );
}

function safeLazyImport<P extends object = Record<string, never>>(
  loader: () => Promise<{ default?: unknown }>,
): () => Promise<{ default: React.ComponentType<P> }> {
  return () =>
    loader()
      .then((mod) => ({
        default: (mod.default ?? mod) as React.ComponentType<P>,
      }))
      .catch((err) => {
        if (tryRecoverChunkLoadError(err)) {
          const Reloading = () => <PageLoader />;
          return { default: Reloading as unknown as React.ComponentType<P> };
        }
        const Failed = () => {
          throw err instanceof Error ? err : new Error(String(err));
        };
        return { default: Failed as unknown as React.ComponentType<P> };
      });
}

const Landing = lazy(safeLazyImport(() => import("./pages/Landing")));
const Login = lazy(safeLazyImport(() => import("./pages/Login")));
const Signup = lazy(safeLazyImport(() => import("./pages/Signup")));

// FLN Command Center — 100% from screenshots, now the main dashboard
const FLNCommandCenter = lazy(
  safeLazyImport(() => import("./pages/FLNCommandCenter")),
);
const Dashboard = lazy(safeLazyImport(() => import("./pages/Dashboard")));
const ClassRoster = lazy(safeLazyImport(() => import("./pages/ClassRoster")));
const ReportCard = lazy(safeLazyImport(() => import("./pages/ReportCard")));
const MtrTracking = lazy(safeLazyImport(() => import("./pages/MtrTracking")));
const StudentSearch = lazy(
  safeLazyImport(() => import("./pages/StudentSearch")),
);
const Import = lazy(safeLazyImport(() => import("./pages/Import")));
const Settings = lazy(safeLazyImport(() => import("./pages/Settings")));
const QrIds = lazy(safeLazyImport(() => import("./pages/QrIds")));
const DataEntryConsole = lazy(
  safeLazyImport(() => import("./pages/DataEntryConsole")),
);
const DailyAttendance = lazy(
  safeLazyImport(() => import("./pages/DailyAttendance")),
);
const SkillGapHeatmap = lazy(
  safeLazyImport(() => import("./pages/SkillGapHeatmap")),
);
const FLNRubricEntry = lazy(
  safeLazyImport(() => import("./pages/FLNRubricEntry")),
);
const AdminDashboard = lazy(
  safeLazyImport(() => import("./pages/AdminDashboard")),
);
const PromotionCenter = lazy(
  safeLazyImport(() => import("./pages/PromotionCenter")),
);
const TokenShowcase = import.meta.env.DEV
  ? lazy(safeLazyImport(() => import("./pages/TokenShowcase")))
  : null;
const TypographyLab = import.meta.env.DEV
  ? lazy(safeLazyImport(() => import("./pages/TypographyLab")))
  : null;
const FontTest = import.meta.env.DEV
  ? lazy(safeLazyImport(() => import("./pages/FontTest")))
  : null;
const NotFound = lazy(safeLazyImport(() => import("./pages/NotFound")));

function lazyPage(node: React.ReactNode, routeName: string) {
  return (
    <RouteErrorBoundary routeName={routeName} resetKey={routeName}>
      <Suspense fallback={<PageLoader />}>{node}</Suspense>
    </RouteErrorBoundary>
  );
}

export default function App({
  initPromise,
}: {
  initPromise?: Promise<SafeDbOpenResult | void>;
}) {
  const school = useLiveQuery(() => db.school.get("school"));
  const [initDone, setInitDone] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    const name = school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়";
    document.title = name;
  }, [school]);

  useEffect(() => {
    if (!initPromise) {
      setInitDone(true);
      return;
    }

    let cancelled = false;
    let settled = false;
    const t = setTimeout(() => {
      if (!settled && !cancelled) {
        settled = true;
        setInitError("ডাটাবেস চালু হতে অতিরিক্ত সময় নিচ্ছে");
        setInitDone(true);
      }
    }, APP_BOOT_TIMEOUT_MS);

    initPromise
      .then((res) => {
        if (cancelled) return;
        clearTimeout(t);
        if (res && typeof res === "object" && "ok" in res) {
          if (res.ok) {
            setInitError(null);
          } else if (!settled) {
            setInitError(res.error || "ডাটাবেস চালু করতে সমস্যা হয়েছে");
          }
        } else {
          setInitError(null);
        }
        settled = true;
        setInitDone(true);
      })
      .catch((err) => {
        if (cancelled) return;
        clearTimeout(t);
        if (!settled) {
          setInitError(
            err instanceof Error ? err.message : "ডাটাবেস চালু করতে সমস্যা হয়েছে",
          );
        }
        settled = true;
        setInitDone(true);
      });

    return () => {
      cancelled = true;
      settled = true;
      clearTimeout(t);
    };
  }, [initPromise]);

  if (!initDone) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface text-gray-900 p-4">
        <div className="text-center max-w-xs w-full">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-bd-green-800 to-bd-green-900 text-white font-heading font-bold text-2xl flex items-center justify-center mx-auto mb-5 shadow-lg shadow-bd-green-900/15 border border-bd-green-700/40">
            বে
          </div>
          <div className="w-9 h-9 rounded-full border-4 border-bd-green-200 border-t-bd-green-700 animate-spin mx-auto mb-4" />
          <h1 className="text-base font-heading font-bold text-gray-900">
            BGPS
          </h1>
          <p className="text-xs text-gray-500 mt-1 font-medium">
            ডাটাবেস চালু হচ্ছে…
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-overline font-medium text-emerald-800">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            বেজখণ্ড সঃ প্রাঃ বিদ্যালয়
          </div>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <SyncedOfflineBanner />
      <SwUpdatePrompt />
      {initError && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-300 text-amber-950 px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-3"
        >
          <span>
            <strong>ডাটাবেস সতর্কতা:</strong> {initError}। অনুগ্রহ করে ব্রাউজার
            রিলোড করুন বা স্টোরেজ পরীক্ষা করুন।
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-2.5 py-1 rounded-md bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800"
            >
              পুনরায় চেষ্টা
            </button>
            <button
              type="button"
              onClick={() => setInitError(null)}
              aria-label="সতর্কতা বন্ধ করুন"
              className="px-1.5 py-0.5 rounded text-amber-800 hover:bg-amber-200/70 font-bold"
            >
              ×
            </button>
          </div>
        </div>
      )}
      <ErrorBoundary routeName="root">
        <Routes>
          <Route path="/" element={lazyPage(<Landing />, "landing")} />
          <Route path="/login" element={lazyPage(<Login />, "login")} />
          <Route path="/signup" element={lazyPage(<Signup />, "signup")} />
          {import.meta.env.DEV && TokenShowcase && (
            <Route
              path="/tokens"
              element={lazyPage(<TokenShowcase />, "tokens")}
            />
          )}
          {import.meta.env.DEV && TypographyLab && (
            <Route
              path="/typography-lab"
              element={lazyPage(<TypographyLab />, "typography-lab")}
            />
          )}
          {import.meta.env.DEV && FontTest && (
            <>
              <Route
                path="/dev/font-test"
                element={lazyPage(<FontTest />, "dev-font-test")}
              />
              <Route
                path="/app/dev/font-test"
                element={lazyPage(<FontTest />, "app-dev-font-test")}
              />
            </>
          )}
          <Route
            path="app/*"
            element={
              <ProtectedRoute>
                <Suspense fallback={<PageLoader />}>
                  <Layout />
                </Suspense>
              </ProtectedRoute>
            }
          >
            <Route index element={lazyPage(<Dashboard />, "dashboard")} />
            <Route
              path="dashboard"
              element={lazyPage(<Dashboard />, "dashboard")}
            />
            {import.meta.env.DEV && FontTest && (
              <Route
                path="dev/font-test"
                element={lazyPage(<FontTest />, "app-dev-font-test")}
              />
            )}
            <Route
              path="roster"
              element={
                <ProtectedRoute resource="student" action="read">
                  {lazyPage(<ClassRoster />, "roster")}
                </ProtectedRoute>
              }
            />
            <Route
              path="attendance"
              element={
                <ProtectedRoute resource="attendance" action="read">
                  {lazyPage(<DailyAttendance />, "attendance")}
                </ProtectedRoute>
              }
            />
            <Route
              path="report-card"
              element={
                <ProtectedRoute resource="report_card" action="read">
                  {lazyPage(<ReportCard />, "report-card")}
                </ProtectedRoute>
              }
            />
            <Route
              path="promotion"
              element={
                <ProtectedRoute resource="student" action="update">
                  {lazyPage(<PromotionCenter />, "promotion")}
                </ProtectedRoute>
              }
            />
            <Route
              path="mtr"
              element={
                <ProtectedRoute resource="mtr" action="read">
                  {lazyPage(<MtrTracking />, "mtr")}
                </ProtectedRoute>
              }
            />
            <Route
              path="data-entry"
              element={
                <ProtectedRoute resource="marks" action="update">
                  {lazyPage(<DataEntryConsole />, "data-entry")}
                </ProtectedRoute>
              }
            />
            <Route
              path="skill-gap"
              element={
                <ProtectedRoute resource="fln" action="read">
                  {lazyPage(<SkillGapHeatmap />, "skill-gap")}
                </ProtectedRoute>
              }
            />
            <Route
              path="search"
              element={
                <ProtectedRoute resource="student" action="read">
                  {lazyPage(<StudentSearch />, "search")}
                </ProtectedRoute>
              }
            />
            <Route
              path="import"
              element={
                <ProtectedRoute resource="import" action="import">
                  {lazyPage(<Import />, "import")}
                </ProtectedRoute>
              }
            />
            <Route
              path="settings"
              element={
                <ProtectedRoute resource="settings" action="update">
                  {lazyPage(<Settings />, "settings")}
                </ProtectedRoute>
              }
            />
            <Route
              path="qr-ids"
              element={
                <ProtectedRoute resource="qr_ids" action="read">
                  {lazyPage(<QrIds />, "qr-ids")}
                </ProtectedRoute>
              }
            />
            <Route
              path="fln"
              element={
                <ProtectedRoute resource="fln" action="read">
                  {lazyPage(<FLNCommandCenter />, "fln")}
                </ProtectedRoute>
              }
            />
            <Route
              path="fln-entry"
              element={
                <ProtectedRoute resource="fln" action="update">
                  {lazyPage(<FLNRubricEntry />, "fln-entry")}
                </ProtectedRoute>
              }
            />
            <Route path="*" element={lazyPage(<NotFound />, "not-found")} />
          </Route>
          <Route
            path="app/admin"
            element={
              <ProtectedRoute resource="users" action="manage">
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={lazyPage(<AdminDashboard />, "admin")} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
    </ToastProvider>
  );
}
