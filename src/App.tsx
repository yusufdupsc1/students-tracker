import { useLiveQuery } from "dexie-react-hooks";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import ErrorBoundary, {
  RouteErrorBoundary,
} from "./components/organisms/ErrorBoundary";
import { SwUpdatePrompt } from "./components/organisms/SwUpdatePrompt";
import { AppLogoMark } from "./components/atoms/AppLogoMark";
import PageLoader from "./components/atoms/PageLoader";
import { ProtectedRoute } from "./components/organisms/ProtectedRoute";
import { ToastProvider } from "./contexts/ToastContext";
import { APP_BOOT_TIMEOUT_MS, db, type SafeDbOpenResult } from "./db/schema";
import { tryRecoverChunkLoadError } from "./lib/chunkReload";
import { resolveSchoolDisplayName } from "./lib/schoolDefaults";

const Layout = lazy(
  safeLazyImport(() => import("./components/templates/AppShellTemplate")),
);
const SyncedOfflineBanner = lazy(
  safeLazyImport(() => import("./components/organisms/SyncedOfflineBanner")),
);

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
const ResetPassword = lazy(
  safeLazyImport(() => import("./pages/ResetPassword")),
);
const VerifyCredential = lazy(
  safeLazyImport(() => import("./pages/VerifyCredential")),
);
const StipendReturn = lazy(
  safeLazyImport(() => import("./pages/StipendReturn")),
);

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
const MasterAdminCockpit = lazy(
  safeLazyImport(() => import("./pages/MasterAdminCockpit")),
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
      <Suspense fallback={<PageLoader delayMs={150} />}>{node}</Suspense>
    </RouteErrorBoundary>
  );
}

export default function App({
  initPromise,
}: {
  initPromise?: Promise<SafeDbOpenResult | void>;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  // Redirect Supabase email verification callbacks directly to /login?verified=1
  // across Central Admin, School Admin, and Assistant Teacher accounts.
  useEffect(() => {
    const rawHash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(rawHash);
    const searchParams = new URLSearchParams(window.location.search);
    const callbackType = (
      hashParams.get("type") ||
      searchParams.get("type") ||
      ""
    ).toLowerCase();

    if (callbackType === "recovery") {
      if (location.pathname !== "/reset-password") {
        void navigate(
          `/reset-password${window.location.search}${window.location.hash}`,
          { replace: true },
        );
      }
      return;
    }

    const isEmailVerifyCallback =
      callbackType === "signup" ||
      callbackType === "email" ||
      callbackType === "invite" ||
      (callbackType === "magiclink" && hashParams.has("access_token"));

    if (isEmailVerifyCallback) {
      const nextParams = new URLSearchParams();
      nextParams.set("verified", "1");
      const emailParam =
        searchParams.get("email") || hashParams.get("email") || "";
      if (emailParam.trim()) {
        nextParams.set("email", emailParam.trim());
      }
      const target = `/login?${nextParams.toString()}`;
      if (window.location.hash) {
        window.history.replaceState(null, "", target);
      }
      if (location.pathname !== "/login" || !searchParams.has("verified")) {
        void navigate(target, { replace: true });
      }
    }
  }, [location.pathname, location.search, location.hash, navigate]);

  const isSchoolWorkspaceRoute =
    location.pathname.startsWith("/app") &&
    !location.pathname.startsWith("/app/master-admin");
  const [initDone, setInitDone] = useState(false);
  const [showSkipBoot, setShowSkipBoot] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const school = useLiveQuery(
    () => (initDone ? db.school.get("school") : undefined),
    [initDone],
  );

  useEffect(() => {
    if (location.pathname.startsWith("/app/master-admin")) {
      document.title = "সেন্ট্রাল অ্যাডমিন প্যানেল • BD-GPS";
    } else if (location.pathname.startsWith("/app")) {
      document.title = resolveSchoolDisplayName(school?.name);
    } else {
      document.title = "সরকারি প্রাথমিক শিক্ষা • ডিজিটাল পোর্টাল (BD-GPS)";
    }
  }, [school, location.pathname]);

  useEffect(() => {
    if (!initPromise) {
      setInitDone(true);
      return;
    }

    let cancelled = false;
    let settled = false;
    const UI_BOOT_SPLASH_MAX_MS = Math.min(2500, APP_BOOT_TIMEOUT_MS);

    const skipHintTimer = setTimeout(() => {
      if (!settled && !cancelled) {
        setShowSkipBoot(true);
      }
    }, 1200);

    const t = setTimeout(() => {
      if (!settled && !cancelled) {
        settled = true;
        setInitDone(true);
      }
    }, UI_BOOT_SPLASH_MAX_MS);

    initPromise
      .then((res) => {
        if (cancelled) return;
        clearTimeout(t);
        clearTimeout(skipHintTimer);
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
        clearTimeout(skipHintTimer);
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
      clearTimeout(skipHintTimer);
    };
  }, [initPromise]);

  // Never block Landing, Login, Signup, or Central Admin on local IndexedDB boot
  if (!initDone && isSchoolWorkspaceRoute) {
    return (
      <div className="relative min-h-dvh w-full overflow-hidden flex items-center justify-center bg-gradient-to-b from-emerald-50/70 via-surface to-slate-100 dark:from-emerald-950/40 dark:via-slate-950 dark:to-slate-950 text-text-primary p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 rounded-full bg-emerald-500/20 dark:bg-emerald-500/15 blur-3xl"
        />
        <div className="relative w-full max-w-xs rounded-3xl border border-emerald-200/70 dark:border-emerald-500/20 bg-white/80 dark:bg-slate-900/75 backdrop-blur-xl shadow-2xl shadow-emerald-950/15 dark:shadow-black/50 px-6 py-8 text-center">
          <div className="relative mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-bd-green-800 via-bd-green-900 to-bd-green-950 border border-emerald-400/35 shadow-xl shadow-bd-green-900/35 flex items-center justify-center">
            <AppLogoMark size={38} />
          </div>
          <div className="mt-4 text-micro font-bold uppercase tracking-[0.2em] text-bd-green-700 dark:text-emerald-400">
            BD-GPS
          </div>
          <h1 className="mt-1 text-base font-heading font-bold text-text-primary">
            সরকারি প্রাথমিক শিক্ষা পোর্টাল
          </h1>
          <div
            aria-hidden="true"
            className="mx-auto mt-4 w-44 h-1.5 rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden"
          >
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-bd-green-700 animate-[bdgps-slide_1.15s_cubic-bezier(0.4,0,0.2,1)_infinite]" />
          </div>
          <p className="mt-3 text-xs text-text-secondary font-medium">
            ডাটাবেস ও সেশন প্রস্তুত হচ্ছে…
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 dark:bg-emerald-400/10 border border-emerald-500/25 text-overline font-semibold text-bd-green-800 dark:text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            অফলাইন-ফার্স্ট • রিয়েল-টাইম সিঙ্ক
          </div>
          {showSkipBoot && (
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInitDone(true)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold transition-colors cursor-pointer"
              >
                সরাসরি প্রবেশ
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-800 text-text-primary text-xs font-semibold hover:bg-surface-muted transition-colors cursor-pointer"
              >
                রিলোড
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      {isSchoolWorkspaceRoute && (
        <Suspense fallback={null}>
          <SyncedOfflineBanner />
        </Suspense>
      )}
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
          <Route
            path="/reset-password"
            element={lazyPage(<ResetPassword />, "reset-password")}
          />
          <Route
            path="/verify"
            element={lazyPage(<VerifyCredential />, "verify")}
          />
          <Route
            path="/verify/:studentId"
            element={lazyPage(<VerifyCredential />, "verify")}
          />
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
              path="stipend-return"
              element={
                <ProtectedRoute resource="attendance" action="read">
                  {lazyPage(<StipendReturn />, "stipend-return")}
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
            <Route
              path="admin"
              element={
                <ProtectedRoute resource="users" action="manage">
                  {lazyPage(<AdminDashboard />, "admin")}
                </ProtectedRoute>
              }
            />
            <Route path="*" element={lazyPage(<NotFound />, "not-found")} />
          </Route>
          <Route
            path="app/master-admin"
            element={
              <ProtectedRoute resource="users" action="manage">
                {lazyPage(<MasterAdminCockpit />, "master-admin")}
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
    </ToastProvider>
  );
}
