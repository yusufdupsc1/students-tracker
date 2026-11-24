import { Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense, useEffect, useState, useCallback } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import Layout from "./components/Layout";
import PageLoader from "./components/PageLoader";
import ErrorBoundary from "./components/ErrorBoundary";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { OfflineBanner } from "./components/OfflineBanner";
import { ToastProvider, useToast } from "./components/Toast";
import { db } from "./db/schema";

function safeLazyImport(
  loader: () => Promise<{ default?: unknown }>,
): () => Promise<{ default: React.ComponentType }> {
  return () =>
    loader()
      .then((mod) => ({
        default: (mod.default ?? mod) as React.ComponentType,
      }))
      .catch((err) => {
        const Failed = () => {
          throw err instanceof Error ? err : new Error(String(err));
        };
        return { default: Failed as unknown as React.ComponentType };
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
const SkillGapHeatmap = lazy(
  safeLazyImport(() => import("./pages/SkillGapHeatmap")),
);
const FLNRubricEntry = lazy(
  safeLazyImport(() => import("./pages/FLNRubricEntry")),
);
const AdminDashboard = lazy(
  safeLazyImport(() => import("./pages/AdminDashboard")),
);
const TokenShowcase = lazy(
  safeLazyImport(() => import("./pages/TokenShowcase")),
);
const TypographyLab = lazy(
  safeLazyImport(() => import("./pages/TypographyLab")),
);
const FontTest = lazy(safeLazyImport(() => import("./pages/FontTest")));
const NotFound = lazy(safeLazyImport(() => import("./pages/NotFound")));

function lazyPage(node: React.ReactNode) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoader />}>{node}</Suspense>
    </ErrorBoundary>
  );
}

/**
 * PWA Update Listener — shows a Bengali toast when a new Service Worker
 * version is waiting to activate, with an "আপডেট করুন" (Update) button
 * that reloads the app to apply it. Non-disruptive: no abrupt reloads.
 */
function PWAUpdateListener() {
  const { show } = useToast();

  const handleUpdate = useCallback(() => {
    if ("serviceWorker" in navigator) {
      import("virtual:pwa-register")
        .then(({ registerSW }) => {
          const updateSW = registerSW({
            immediate: true,
            onNeedRefresh: () => {
              show(
                "নতুন সংস্করণ প্রস্তুত — আপডেট করুন",
                "info",
                () => {
                  updateSW(true);
                },
              );
            },
            onOfflineReady: () => {
              // App is fully offline-ready; silent.
            },
          });
        })
        .catch(() => {});
    }
  }, [show]);

  useEffect(() => {
    handleUpdate();
  }, [handleUpdate]);

  return null;
}

export default function App({ initPromise }: { initPromise?: Promise<void> }) {
  const school = useLiveQuery(() => db.school.get("school"));
  const [initDone, setInitDone] = useState(false);

  useEffect(() => {
    const name = school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়";
    document.title = name;
  }, [school]);

  useEffect(() => {
    if (initPromise) {
      initPromise.then(() => setInitDone(true)).catch(() => setInitDone(true));
      const t = setTimeout(() => setInitDone(true), 2000);
      return () => clearTimeout(t);
    } else {
      setInitDone(true);
    }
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
            বেজখণ্ড ট্র্যাকার
          </h1>
          <p className="text-xs text-gray-500 mt-1 font-medium">
            ডাটাবেস চালু হচ্ছে…
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-overline font-medium text-emerald-800">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            ১০০% অফলাইন • IndexedDB
          </div>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <PWAUpdateListener />
      <OfflineBanner />
      <ErrorBoundary>
        <Routes>
          <Route path="/" element={lazyPage(<Landing />)} />
          <Route path="/login" element={lazyPage(<Login />)} />
          <Route path="/signup" element={lazyPage(<Signup />)} />
          <Route path="/tokens" element={lazyPage(<TokenShowcase />)} />
          <Route path="/typography-lab" element={lazyPage(<TypographyLab />)} />
          <Route path="/dev/font-test" element={lazyPage(<FontTest />)} />
          <Route path="/app/dev/font-test" element={lazyPage(<FontTest />)} />
          <Route
            path="app/*"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={lazyPage(<FLNCommandCenter />)} />
            <Route path="dashboard" element={lazyPage(<Dashboard />)} />
            <Route path="dev/font-test" element={lazyPage(<FontTest />)} />
            <Route path="roster" element={lazyPage(<ClassRoster />)} />
            <Route path="report-card" element={lazyPage(<ReportCard />)} />
            <Route path="mtr" element={lazyPage(<MtrTracking />)} />
            <Route path="data-entry" element={lazyPage(<DataEntryConsole />)} />
            <Route path="skill-gap" element={lazyPage(<SkillGapHeatmap />)} />
            <Route path="search" element={lazyPage(<StudentSearch />)} />
            <Route path="import" element={lazyPage(<Import />)} />
            <Route path="settings" element={lazyPage(<Settings />)} />
            <Route path="qr-ids" element={lazyPage(<QrIds />)} />
            <Route path="fln" element={lazyPage(<FLNCommandCenter />)} />
            <Route path="fln-entry" element={lazyPage(<FLNRubricEntry />)} />
            <Route path="*" element={lazyPage(<NotFound />)} />
          </Route>
          <Route
            path="app/admin"
            element={
              <ProtectedRoute requireAdmin>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={lazyPage(<AdminDashboard />)} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
    </ToastProvider>
  );
}
