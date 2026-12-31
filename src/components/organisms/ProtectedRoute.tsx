import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { isPrimaryAdminEmail } from "../../lib/localAuth";
import {
  can,
  deriveActorFromVerifiedUser,
  type Action,
  type ResourceType,
} from "../../auth/policy";
import { Button, PageLoader } from "../atoms";

export interface ProtectedRouteProps {
  readonly children: ReactNode;
  readonly requireAdmin?: boolean | undefined;
  readonly resource?: ResourceType | undefined;
  readonly action?: Action | undefined;
}

/**
 * Route guard organism enforcing verified authentication and role/resource policy.
 */
export function ProtectedRoute({
  children,
  requireAdmin = false,
  resource,
  action = "read",
}: ProtectedRouteProps) {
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
          <p className="text-sm text-text-secondary mb-4">
            {dbInitError}। নিরাপত্তার স্বার্থে অনুগ্রহ করে পুনরায় চেষ্টা করুন।
          </p>
          <Button variant="primary" onClick={() => window.location.reload()}>
            পুনরায় চেষ্টা
          </Button>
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

  if (!profile || !verifiedActor) {
    return (
      <div className="min-h-full flex items-center justify-center bg-gradient-to-br from-bd-green-50 via-white to-bd-green-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20 p-4">
        <div className="glass-card p-8 max-w-md text-center">
          <h1 className="text-lg font-heading font-bold text-amber-700 dark:text-amber-400 mb-3">
            প্রোফাইল পাওয়া যায়নি
          </h1>
          <p className="text-sm text-text-secondary mb-4">
            আপনার সেশন পুরানো বা অনুমোদিত নয়। অনুগ্রহ করে লগআউট করে আবার লগইন করুন।
          </p>
          <div className="flex gap-3 justify-center">
            <Button variant="primary" onClick={() => window.location.reload()}>
              রিফ্রেশ
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                localStorage.removeItem("bejkhonda-session");
                window.location.href = "/login";
              }}
            >
              লগআউট
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isCentralAdmin =
    isPrimaryAdminEmail(profile.email) || profile.school_id === "__central__";
  const isCentralRoute = location.pathname.startsWith("/app/master-admin");
  if (isCentralAdmin && !isCentralRoute) {
    return <Navigate to="/app/master-admin" replace />;
  }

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
