import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircleIcon,
  AppLogo,
  ArrowLeftIcon,
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
} from "../components/atoms";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { updateSupabasePassword } from "../lib/supabaseAuth";

function extractRecoveryTokenFromUrl(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hash);
  const fromHash = hashParams.get("access_token")?.trim();
  if (fromHash) return fromHash;
  const queryParams = new URLSearchParams(window.location.search);
  return queryParams.get("access_token")?.trim() || "";
}

export default function ResetPassword() {
  const navigate = useNavigate();
  const [accessToken, setAccessToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    const token = extractRecoveryTokenFromUrl();
    setAccessToken(token);
    if (token && window.location.hash) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!accessToken) {
      setError(
        "রিসেট লিংকটি মেয়াদোত্তীর্ণ বা অকার্যকর। লগইন পেজ থেকে নতুন রিসেট লিংক পাঠান।",
      );
      return;
    }
    if (password.length < 8) {
      setError("নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।");
      return;
    }
    if (password !== confirmPassword) {
      setError("পাসওয়ার্ড দুটি মেলেনি। আবার নিশ্চিত করুন।");
      return;
    }

    setBusy(true);
    const res = await updateSupabasePassword(accessToken, password);
    setBusy(false);
    if (!res.ok) {
      setError(
        res.reason === "network_error"
          ? "ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।"
          : "পাসওয়ার্ড আপডেট করা যায়নি। রিসেট লিংকের মেয়াদ শেষ হয়ে থাকতে পারে।",
      );
      return;
    }
    setDone(true);
    setTimeout(() => {
      void navigate("/login", { replace: true });
    }, 2200);
  }

  return (
    <div className="min-h-dvh w-full overflow-x-clip flex flex-col justify-between p-4 sm:p-6 lg:p-10 bg-gradient-to-br from-bd-green-50/40 via-white to-bd-red-50/20 dark:from-slate-950 dark:via-slate-950 dark:to-bd-green-950/25">
      <div className="w-full max-w-md mx-auto flex items-center justify-between gap-3">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-text-secondary hover:text-bd-green-800 dark:hover:text-emerald-300 transition-colors py-2"
        >
          <ArrowLeftIcon size={15} />
          <span>লগইনে ফিরুন</span>
        </Link>
        <DarkModeToggle />
      </div>

      <main className="w-full max-w-md mx-auto my-6">
        <div className="mb-5">
          <AppLogo
            size={44}
            theme="dark"
            title="সরকারি প্রাথমিক শিক্ষা"
            subtitle="BD-GPS ডিজিটাল পোর্টাল"
          />
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/90 dark:border-slate-800 shadow-xl shadow-bd-green-900/5 dark:shadow-black/30 p-6 sm:p-8">
          <h1 className="text-xl sm:text-2xl font-heading font-bold text-gray-900 dark:text-slate-100 leading-snug">
            নতুন পাসওয়ার্ড সেট করুন
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
            আপনার অ্যাকাউন্টের জন্য কমপক্ষে ৮ অক্ষরের একটি নিরাপদ পাসওয়ার্ড দিন।
          </p>

          {done ? (
            <div
              role="status"
              className="mt-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 p-4 flex items-start gap-2.5 text-sm"
            >
              <CheckCircleIcon
                size={18}
                className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
              />
              <div>
                <p className="font-heading font-bold">
                  পাসওয়ার্ড সফলভাবে পরিবর্তিত হয়েছে!
                </p>
                <p className="text-xs mt-1">
                  আপনাকে লগইন পেজে নিয়ে যাওয়া হচ্ছে…
                </p>
              </div>
            </div>
          ) : (
            <>
              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-2xl bg-red-50 dark:bg-rose-950/40 border border-red-300 dark:border-rose-900/60 text-red-900 dark:text-rose-200 text-sm px-4 py-3 flex items-center gap-2.5"
                >
                  <AlertCircleIcon
                    size={16}
                    className="text-bd-red-600 dark:text-rose-400 shrink-0"
                  />
                  <span className="font-medium">{error}</span>
                </div>
              )}

              {!accessToken && !error && (
                <div
                  role="alert"
                  className="mt-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 text-xs sm:text-sm px-4 py-3 leading-relaxed"
                >
                  বৈধ পাসওয়ার্ড রিসেট লিংক পাওয়া যায়নি। আপনার ইমেইলে পাঠানো লিংকে
                  ক্লিক করুন অথবা{" "}
                  <Link
                    to="/login"
                    className="font-heading font-bold underline"
                  >
                    লগইন পেজ
                  </Link>{" "}
                  থেকে নতুন রিসেট লিংক অনুরোধ করুন।
                </div>
              )}

              <form
                onSubmit={(e) => void onSubmit(e)}
                className="mt-6 space-y-4"
                noValidate
              >
                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1.5"
                  >
                    নতুন পাসওয়ার্ড
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                      <LockIcon size={17} />
                    </span>
                    <input
                      id="reset-new-password"
                      type={showPass ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      placeholder="কমপক্ষে ৮ অক্ষর"
                      className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 pl-10 pr-24 py-2.5 text-base sm:text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={
                        showPass ? "পাসওয়ার্ড আড়াল করুন" : "পাসওয়ার্ড প্রদর্শন করুন"
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-11 inline-flex items-center justify-center gap-1 px-2.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-600 dark:text-slate-300 text-xs font-semibold transition-colors"
                    >
                      {showPass ? (
                        <EyeOffIcon size={15} />
                      ) : (
                        <EyeIcon size={15} />
                      )}
                      <span>{showPass ? "লুকান" : "দেখুন"}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1.5"
                  >
                    নতুন পাসওয়ার্ড নিশ্চিত করুন
                  </label>
                  <input
                    id="reset-confirm-password"
                    type={showPass ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    placeholder="আবার লিখুন"
                    className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 px-3.5 py-2.5 text-base sm:text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy || !accessToken}
                  className="w-full min-h-11 inline-flex items-center justify-center rounded-xl bg-bd-green-800 text-white py-3 text-sm sm:text-base font-heading font-bold hover:bg-bd-green-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg shadow-bd-green-900/15"
                >
                  {busy ? "সংরক্ষণ হচ্ছে…" : "পাসওয়ার্ড আপডেট করুন"}
                </button>
              </form>
            </>
          )}
        </div>
      </main>

      <div className="w-full max-w-md mx-auto text-center text-xs text-slate-500 dark:text-slate-400">
        সরকারি প্রাথমিক শিক্ষা পোর্টাল (BD-GPS)
      </div>
    </div>
  );
}
