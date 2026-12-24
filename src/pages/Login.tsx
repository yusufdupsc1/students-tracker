import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { AppLogo } from "../components/atoms";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { AlertCircleIcon } from "../components/atoms";
import { isFirstRunSetup } from "../lib/localAuth";
import { reportError } from "../lib/errorReporter";
import { sanitizeReturnUrl } from "../lib/navigation";

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);

  useEffect(() => {
    let active = true;
    void isFirstRunSetup()
      .then((firstRun) => {
        if (active) setNeedsFirstRunSetup(firstRun);
      })
      .catch((err: unknown) => {
        reportError(err, "Login.isFirstRunSetup");
      });
    return () => {
      active = false;
    };
  }, []);

  const rawReturn = searchParams.get("returnTo") || searchParams.get("next");
  const stateFrom = (
    location.state as {
      from?: { pathname: string; search?: string; hash?: string };
    }
  )?.from;
  const statePath = stateFrom
    ? stateFrom.pathname + (stateFrom.search || "") + (stateFrom.hash || "")
    : undefined;
  const destination = sanitizeReturnUrl(rawReturn || statePath || "", "/app");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("ইমেইল ও পাসওয়ার্ড দিন");
      return;
    }
    setError("");
    setBusy(true);
    const { error } = await signIn(email, password);
    if (error) {
      setError(error.message || "লগইন ব্যর্থ হয়েছে। ইমেইল বা পাসওয়ার্ড চেক করুন।");
      setBusy(false);
    } else {
      void navigate(destination, { replace: true });
    }
  }

  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-2">
      {/* Left — form */}
      <main className="flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-gray-50 via-white to-emerald-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20">
        <div className="w-full max-w-md">
          {/* Logo */}
          <div className="flex items-center justify-between gap-3 mb-6">
            <AppLogo size={40} theme="dark" subtitle="বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" />
            <DarkModeToggle />
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-[1.5rem] border border-gray-200 dark:border-slate-800 shadow-xl shadow-gray-900/5 dark:shadow-black/20 p-5 sm:p-7">
            <h1 className="text-xl sm:text-2xl font-heading font-bold text-gray-900 dark:text-slate-100 leading-snug">
              স্বাগতম
            </h1>
            <p className="text-sm text-slate-700 dark:text-slate-300 mt-2">
              আপনার স্কুল অ্যাকাউন্টে প্রবেশ করুন
            </p>

            {needsFirstRunSetup && (
              <div className="mt-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200 text-xs sm:text-sm px-4 py-3 space-y-1.5">
                <p className="font-semibold">
                  প্রথমবার ব্যবহার? কোনো অ্যাডমিন অ্যাকাউন্ট তৈরি করা হয়নি।
                </p>
                <Link
                  to={`/signup${rawReturn ? `?returnTo=${encodeURIComponent(rawReturn)}` : ""}`}
                  className="inline-block font-bold underline text-bd-green-800 dark:text-emerald-300"
                >
                  প্রধান অ্যাডমিন সেটআপ শুরু করুন →
                </Link>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-6 rounded-2xl bg-red-50 dark:bg-rose-950/30 border border-red-300 dark:border-rose-900/50 text-red-900 dark:text-rose-200 text-sm px-4 py-3 flex items-center gap-2.5"
              >
                <AlertCircleIcon
                  size={16}
                  className="text-red-700 dark:text-rose-400 shrink-0"
                />
                <span className="font-medium">{error}</span>
              </div>
            )}

            <form
              onSubmit={(e) => void onSubmit(e)}
              className="mt-6 space-y-4"
              noValidate
            >
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-semibold text-gray-800 dark:text-slate-200 mb-1.5"
                >
                  ইমেইল
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-base sm:text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/20 transition-all"
                  placeholder="admin@school.edu.bd"
                />
              </div>
              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-gray-800 dark:text-slate-200 mb-1.5"
                >
                  পাসওয়ার্ড
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 pr-20 text-base sm:text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/20 transition-all"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    aria-label={
                      showPass ? "পাসওয়ার্ড আড়াল করুন" : "পাসওয়ার্ড প্রদর্শন করুন"
                    }
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[48px] min-h-[44px] inline-flex items-center justify-center px-2.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 text-xs font-semibold"
                  >
                    {showPass ? "লুকান" : "দেখুন"}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-bd-green-800 text-white py-3 text-sm font-semibold hover:bg-bd-green-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg shadow-bd-green-900/10"
              >
                {busy ? (
                  <>
                    <svg
                      className="animate-spin h-4 w-4 text-white"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                      />
                    </svg>
                    <span>লগইন হচ্ছে…</span>
                  </>
                ) : (
                  <span>লগইন →</span>
                )}
              </button>
            </form>

            <div className="mt-6 flex items-center gap-3">
              <div className="flex-1 h-px bg-gray-200 dark:bg-slate-800" />
              <span className="text-xs text-gray-700 dark:text-slate-400 font-bold">
                বা
              </span>
              <div className="flex-1 h-px bg-gray-200 dark:bg-slate-800" />
            </div>

            <p className="mt-6 text-center text-sm text-gray-700 dark:text-slate-300">
              অ্যাকাউন্ট নেই?{" "}
              <Link
                to={`/signup${rawReturn ? `?returnTo=${encodeURIComponent(rawReturn)}` : ""}`}
                className="font-bold text-gray-950 dark:text-emerald-400 underline hover:text-bd-green-800 dark:hover:text-emerald-300"
              >
                সাইন আপ করুন
              </Link>
            </p>
          </div>

          <p className="mt-5 text-center text-xs text-slate-700 dark:text-slate-300 font-medium">
            নিরাপদ অফলাইন স্কুল পোর্টাল
          </p>
        </div>
      </main>

      {/* Right — branding (hidden on mobile) */}
      <div className="hidden lg:flex items-center justify-center bg-gray-900 text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-900 via-gray-900 to-teal-900" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-emerald-600 rounded-full blur-[100px] opacity-20" />
        <div className="absolute -bottom-24 -left-24 w-[500px] h-[500px] bg-teal-600 rounded-full blur-[120px] opacity-15" />
        <div className="relative flex flex-col justify-center p-12 max-w-lg w-full">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium w-fit">
            <span className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse" />
            ১-৫ ক্লাস • ১০০% অফলাইন
          </div>
          <h2 className="text-4xl font-heading font-bold mt-6 leading-tight">
            স্কুল ম্যানেজমেন্ট
            <br />
            <span className="text-emerald-200">সহজ, দ্রুত, নির্ভরযোগ্য</span>
          </h2>
          <p className="text-white/70 mt-4 leading-relaxed">
            হাজিরা, নম্বর, ফলাফল কার্ড, MTR — সব এক জায়গায়। Excel/CSV/JSON থেকে
            ইমপোর্ট, এক ক্লিকে প্রিন্ট।
          </p>
          <div className="mt-8 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <div className="text-xl font-bold">৫</div>
              <div className="text-xs text-white/70">ক্লাস</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <div className="text-xl font-bold">∞</div>
              <div className="text-xs text-white/70">শিক্ষার্থী</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <div className="text-xl font-bold">০৳</div>
              <div className="text-xs text-white/70">আজীবন ফ্রি</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
