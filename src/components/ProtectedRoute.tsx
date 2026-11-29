import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import {
  can,
  deriveActorFromVerifiedUser,
  type Action,
  type ResourceType,
} from "../auth/policy";

import PageLoader from "./PageLoader";

export function ProtectedRoute({
  children,
  requireAdmin = false,
  resource,
  action = "read",
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
  resource?: ResourceType;
  action?: Action;
}) {
  const { user, profile, actor, loading, dbInitError } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface">
        <PageLoader text="ব্যবহারকারী যাচাই হচ্ছে…" />
      </div>
    );
  }

  if (dbInitError && !user) {
    return (
      <div className="min-h-full flex items-center justify-center p-4 bg-surface">
        <div className="glass-card p-8 max-w-md text-center" role="alert">
          <h1 className="text-lg font-heading font-bold text-amber-700 dark:text-amber-400 mb-3">
            সেশন যাচাই করা যায়নি
          </h1>
          <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
            {dbInitError}। নিরাপত্তার স্বার্থে অনুগ্রহ করে পুনরায় চেষ্টা করুন।
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary"
          >
            পুনরায় চেষ্টা
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    const returnTo = location.pathname + location.search + location.hash;
    return (
      <Navigate
        to={`/login?returnTo=${encodeURIComponent(returnTo)}`}
        state={{ from: location }}
        replace
      />
    );
  }

  const verifiedActor = actor ?? deriveActorFromVerifiedUser(profile);

  // If profile missing or unapproved, fail closed
  if (!profile || !verifiedActor) {
    return (
      <div className="min-h-full flex items-center justify-center bg-gradient-to-br from-bd-green-50 via-white to-bd-green-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20 p-4">
        <div className="glass-card p-8 max-w-md text-center">
          <h1 className="text-lg font-heading font-bold text-amber-700 dark:text-amber-400 mb-3">
            প্রোফাইল পাওয়া যায়নি
          </h1>
          <p className="text-sm text-gray-600 dark:text-slate-300 mb-4">
            আপনার সেশন পুরানো বা অনুমোদিত নয়। অনুগ্রহ করে লগআউট করে আবার লগইন করুন।
          </p>
          <div className="flex gap-3 justify-center">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary"
            >
              রিফ্রেশ
            </button>
            <button
              type="button"
              onClick={async () => {
                localStorage.removeItem("bejkhonda-session");
                window.location.href = "/login";
              }}
              className="rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-800 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 px-4 py-2 text-sm font-medium transition-colors"
            >
              লগআউট
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Admin-only routes & policy-based route guard
  if (requireAdmin) {
    const adminDecision = can(verifiedActor, "manage", {
      type: "users",
      schoolId: verifiedActor.scope.schoolId,
    });
    if (!adminDecision.allow) {
      return <Navigate to="/app" replace state={{ from: location }} />;
    }
  }

  if (resource) {
    const decision = can(verifiedActor, action, {
      type: resource,
      schoolId: verifiedActor.scope.schoolId,
    });
    if (!decision.allow) {
      return <Navigate to="/app" replace state={{ from: location }} />;
    }
  }

  return <>{children}</>;
}
