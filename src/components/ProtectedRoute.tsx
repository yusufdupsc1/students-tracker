import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

import PageLoader from "./PageLoader";

export function ProtectedRoute({
  children,
  requireAdmin = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
}) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8fafc]">
        <PageLoader text="ব্যবহারকারী যাচাই হচ্ছে…" />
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

  // Admin-only routes: enforce role-based access server-side equivalent
  if (requireAdmin && profile?.role !== "admin") {
    return <Navigate to="/app" replace state={{ from: location }} />;
  }

  // In local lite mode every authenticated user has trialing access.
  // No external subscription check needed — data is 100% local.
  // If profile missing (very old session), show recovery.
  if (!profile) {
    return (
      <div className="min-h-full flex items-center justify-center bg-gradient-to-br from-bd-green-50 via-white to-bd-green-50/50 p-4">
        <div className="glass-card p-8 max-w-md text-center">
          <h1 className="text-lg font-heading font-bold text-amber-700 mb-3">
            প্রোফাইল পাওয়া যায়নি
          </h1>
          <p className="text-sm text-gray-600 mb-4">
            আপনার সেশন পুরানো। অনুগ্রহ করে লগআউট করে আবার লগইন করুন।
          </p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="btn-primary"
            >
              রিফ্রেশ
            </button>
            <button
              onClick={async () => {
                localStorage.removeItem("bejkhonda-session");
                window.location.href = "/login";
              }}
              className="rounded-xl border border-gray-300 px-4 py-2 text-sm"
            >
              লগআউট
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
