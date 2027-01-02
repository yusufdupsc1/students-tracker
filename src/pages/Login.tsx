import { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import {
  AlertCircleIcon,
  AppLogo,
  AppLogoMark,
  ArrowLeftIcon,
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  PrinterIcon,
  ShieldCheckIcon,
  SyncLiveIcon,
} from "../components/atoms";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { isFirstRunSetup, isPrimaryAdminEmail } from "../lib/localAuth";
import {
  isSupabaseEnvConfigured,
  requestSupabasePasswordReset,
} from "../lib/supabaseAuth";
import { reportError } from "../lib/errorReporter";
import { sanitizeReturnUrl } from "../lib/navigation";

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const initialEmail = searchParams.get("email")?.trim() || "";
  const isEmailVerified = searchParams.get("verified") === "1";
  const isVerifyPending = searchParams.get("verifyPending") === "1";
  const createdSchoolCode = searchParams.get("schoolCode")?.trim() || "";
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showRecoveryHelp, setShowRecoveryHelp] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetStatus, setResetStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);

  useEffect(() => {
    if (isEmailVerified && initialEmail) {
      passwordInputRef.current?.focus();
    }
  }, [isEmailVerified, initialEmail]);

  useEffect(() => {
    // In cloud-backed production, an empty local IndexedDB on a new browser
    // never implies that no cloud admin account exists.
    if (isSupabaseEnvConfigured()) return;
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
  const isCentralAdminPortal = destination.startsWith("/app/master-admin");
  const isSchoolAdminPortal =
    !isCentralAdminPortal && destination.startsWith("/app/admin");
  const portalBadge = isCentralAdminPortal
    ? "সেন্ট্রাল অ্যাডমিন প্যানেল"
    : isSchoolAdminPortal
      ? "বিদ্যালয় অ্যাডমিন প্যানেল"
      : "শিক্ষক ও বিদ্যালয় পোর্টাল";
  const portalSubtitle = isCentralAdminPortal
    ? "সিস্টেমের অধীন সকল বিদ্যালয় ও অ্যাক্সেস নিয়ন্ত্রণের জন্য সাইন ইন করুন"
    : isSchoolAdminPortal
      ? "নিজ বিদ্যালয়ের শিক্ষক, শিক্ষার্থী ও সেটিংস পরিচালনার জন্য সাইন ইন করুন"
      : "আপনার বিদ্যালয়ের ডিজিটাল অ্যাকাউন্টে প্রবেশ করুন";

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
      const target = isPrimaryAdminEmail(email)
        ? "/app/master-admin"
        : destination;
      void navigate(target, { replace: true });
    }
  }

  return (
    <div className="min-h-dvh w-full overflow-x-clip grid grid-cols-1 lg:grid-cols-2 bg-surface dark:bg-slate-950">
      {/* Left — Flagship Auth Stage */}
      <main className="relative flex flex-col justify-between p-4 sm:p-6 lg:p-10 bg-gradient-to-br from-bd-green-50/40 via-white to-bd-red-50/20 dark:from-slate-950 dark:via-slate-950 dark:to-bd-green-950/25">
        {/* Top Utility Bar */}
        <div className="w-full max-w-md mx-auto flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-text-secondary hover:text-bd-green-800 dark:hover:text-emerald-300 transition-colors py-2"
          >
            <ArrowLeftIcon size={15} />
            <span>হোম</span>
          </Link>
          <DarkModeToggle />
        </div>

        {/* Center Card */}
        <div className="w-full max-w-md mx-auto my-6">
          <div className="mb-5">
            <AppLogo
              size={44}
              theme="dark"
              title="সরকারি প্রাথমিক শিক্ষা"
              subtitle="BD-GPS ডিজিটাল পোর্টাল"
            />
          </div>

          <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/90 dark:border-slate-800 shadow-xl shadow-bd-green-900/5 dark:shadow-black/30">
            <div className="p-6 sm:p-8">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-bd-green-50 dark:bg-emerald-950/50 border border-bd-green-200 dark:border-emerald-800/60 text-bd-green-800 dark:text-emerald-300 text-xs font-heading font-semibold mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-bd-red-500" />
                <span>{portalBadge}</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100 leading-snug">
                স্বাগতম
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                {portalSubtitle}
              </p>

              {needsFirstRunSetup && (
                <div className="mt-5 rounded-2xl bg-bd-green-50 dark:bg-emerald-950/40 border border-bd-green-200 dark:border-emerald-800/60 text-bd-green-950 dark:text-emerald-200 text-xs sm:text-sm px-4 py-3.5 space-y-1.5">
                  <p className="font-semibold">
                    প্রথমবার ব্যবহার? কোনো অ্যাডমিন অ্যাকাউন্ট তৈরি করা হয়নি।
                  </p>
                  <Link
                    to={`/signup${rawReturn ? `?returnTo=${encodeURIComponent(rawReturn)}` : ""}`}
                    className="inline-flex items-center gap-1 font-heading font-bold underline text-bd-green-800 dark:text-emerald-300"
                  >
                    <span>প্রধান অ্যাডমিন সেটআপ শুরু করুন</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </div>
              )}

              {isEmailVerified && !error && (
                <div
                  role="status"
                  className="mt-5 flex items-start gap-2.5 rounded-2xl bg-bd-green-50 dark:bg-emerald-950/40 border border-bd-green-200 dark:border-emerald-800/60 text-bd-green-950 dark:text-emerald-200 text-xs sm:text-sm px-4 py-3.5"
                >
                  <ShieldCheckIcon
                    size={18}
                    className="shrink-0 mt-0.5 text-bd-green-700 dark:text-emerald-400"
                  />
                  <div className="space-y-0.5">
                    <p className="font-semibold">ইমেইল ভেরিফিকেশন সফল হয়েছে!</p>
                    <p className="text-xs text-bd-green-800 dark:text-emerald-300">
                      এখন আপনার ইমেইল ও পাসওয়ার্ড দিয়ে সরাসরি লগইন করুন।
                    </p>
                  </div>
                </div>
              )}

              {isVerifyPending && !isEmailVerified && !error && (
                <div
                  role="status"
                  className="mt-5 flex items-start gap-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 text-xs sm:text-sm px-4 py-3.5"
                >
                  <MailIcon
                    size={18}
                    className="shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                  />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      ইমেইল ভেরিফিকেশন লিংক পাঠানো হয়েছে
                    </p>
                    <p className="text-xs text-amber-900 dark:text-amber-300">
                      আপনার ইনবক্সের ভেরিফিকেশন লিংকে ক্লিক করলেই সরাসরি এই লগইন
                      পেইজে ফিরে আসবেন এবং ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করতে
                      পারবেন।
                    </p>
                    {createdSchoolCode && (
                      <p className="text-xs font-mono font-semibold text-amber-950 dark:text-amber-200">
                        বিদ্যালয়ের কোড: {createdSchoolCode}
                      </p>
                    )}
                  </div>
                </div>
              )}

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

              <form
                onSubmit={(e) => void onSubmit(e)}
                className="mt-6 space-y-4"
                noValidate
              >
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1.5"
                  >
                    ইমেইল
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                      <MailIcon size={17} />
                    </span>
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                      className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 pl-10 pr-3.5 py-2.5 text-base sm:text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]"
                      placeholder={
                        isCentralAdminPortal
                          ? "master.admin@portal.gov.bd"
                          : "teacher@school.edu.bd"
                      }
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200"
                    >
                      পাসওয়ার্ড
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRecoveryHelp((v) => !v);
                        setResetStatus(null);
                        if (!resetEmail && email.trim()) {
                          setResetEmail(email.trim());
                        }
                      }}
                      className="text-xs font-semibold text-bd-green-800 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      পাসওয়ার্ড ভুলে গেছেন?
                    </button>
                  </div>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                      <LockIcon size={17} />
                    </span>
                    <input
                      ref={passwordInputRef}
                      id="login-password"
                      name="password"
                      type={showPass ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 pl-10 pr-24 py-2.5 text-base sm:text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      aria-label={
                        showPass ? "পাসওয়ার্ড আড়াল করুন" : "পাসওয়ার্ড প্রদর্শন করুন"
                      }
                      className="absolute right-1.5 inset-y-1.5 inline-flex items-center justify-center gap-1 px-2.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-600 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {showPass ? (
                        <EyeOffIcon size={15} />
                      ) : (
                        <EyeIcon size={15} />
                      )}
                      <span>{showPass ? "লুকান" : "দেখুন"}</span>
                    </button>
                  </div>
                  {showRecoveryHelp && (
                    <div className="mt-2.5 rounded-2xl border border-bd-green-200 dark:border-emerald-800/70 bg-bd-green-50/80 dark:bg-emerald-950/40 p-3.5 space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      <p className="font-heading font-bold text-bd-green-900 dark:text-emerald-200">
                        ইমেইলে পাসওয়ার্ড রিসেট লিংক পাঠান
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="email"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="আপনার নিবন্ধিত ইমেইল লিখুন"
                          aria-label="পাসওয়ার্ড রিসেট ইমেইল"
                          className="flex-1 min-h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={resetBusy}
                          onClick={() => {
                            const targetEmail = (resetEmail || email).trim();
                            if (!targetEmail || !targetEmail.includes("@")) {
                              setResetStatus({
                                type: "error",
                                text: "সঠিক ইমেইল ঠিকানা লিখুন।",
                              });
                              return;
                            }
                            setResetBusy(true);
                            setResetStatus(null);
                            const redirectTo = `${window.location.origin}/reset-password`;
                            void requestSupabasePasswordReset(
                              targetEmail,
                              redirectTo,
                            ).then((res) => {
                              setResetBusy(false);
                              if (res.ok) {
                                setResetStatus({
                                  type: "success",
                                  text: "রিসেট লিংক ইমেইলে পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার চেক করুন।",
                                });
                              } else if (res.reason === "offline") {
                                setResetStatus({
                                  type: "error",
                                  text: "ইন্টারনেট সংযোগ নেই। অনলাইনে এসে আবার চেষ্টা করুন।",
                                });
                              } else {
                                setResetStatus({
                                  type: "error",
                                  text: "ইমেইল পাঠানো যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন বা বিদ্যালয়ের অ্যাডমিনের সাথে যোগাযোগ করুন।",
                                });
                              }
                            });
                          }}
                          className="shrink-0 min-h-10 px-3.5 py-1.5 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white font-heading font-bold transition-colors disabled:opacity-50"
                        >
                          {resetBusy ? "পাঠানো হচ্ছে…" : "রিসেট লিংক পাঠান"}
                        </button>
                      </div>
                      {resetStatus && (
                        <p
                          role="status"
                          className={`font-medium ${
                            resetStatus.type === "success"
                              ? "text-emerald-800 dark:text-emerald-300"
                              : "text-bd-red-700 dark:text-rose-400"
                          }`}
                        >
                          {resetStatus.text}
                        </p>
                      )}
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        ইমেইল অ্যাক্সেস না থাকলে সহকারী শিক্ষকরা নিজ বিদ্যালয়ের
                        অ্যাডমিনের সাথে যোগাযোগ করুন।
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-bd-green-800 text-white py-3 text-sm sm:text-base font-heading font-bold hover:bg-bd-green-900 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-bd-green-900/15"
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
                    <>
                      <span>লগইন</span>
                      <ArrowRightIcon size={16} />
                    </>
                  )}
                </button>
              </form>

              {isCentralAdminPortal ? (
                <p className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-center text-xs text-slate-600 dark:text-slate-300">
                  এই পোর্টালটি কেবল অনুমোদিত সেন্ট্রাল সিস্টেম অ্যাডমিনের জন্য সংরক্ষিত।
                </p>
              ) : (
                <>
                  <div className="mt-6 flex items-center gap-3">
                    <div className="flex-1 h-px bg-gray-200 dark:bg-slate-800" />
                    <span className="text-xs text-gray-500 dark:text-slate-400 font-semibold">
                      অথবা
                    </span>
                    <div className="flex-1 h-px bg-gray-200 dark:bg-slate-800" />
                  </div>

                  <p className="mt-5 text-center text-sm text-gray-700 dark:text-slate-300">
                    নতুন অ্যাকাউন্ট প্রয়োজন?{" "}
                    <Link
                      to={`/signup${rawReturn ? `?returnTo=${encodeURIComponent(rawReturn)}` : ""}`}
                      className="font-heading font-bold text-bd-green-800 dark:text-emerald-400 underline hover:text-bd-green-900 dark:hover:text-emerald-300"
                    >
                      সাইন আপ করুন
                    </Link>
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Trust Note */}
        <p className="w-full max-w-md mx-auto text-center text-xs text-slate-600 dark:text-slate-400 font-medium inline-flex items-center justify-center gap-1.5">
          <ShieldCheckIcon
            size={14}
            className="text-bd-green-700 dark:text-emerald-400 shrink-0"
          />
          <span>নিরাপদ অফলাইন ও লাইভ সিঙ্ক স্কুল পোর্টাল</span>
        </p>
      </main>

      {/* Right — Bangladesh National Heritage Showcase (Desktop) */}
      <aside className="hidden lg:flex items-center justify-center bg-bd-green-950 text-white relative overflow-hidden p-12">
        <div className="absolute inset-0 bg-gradient-to-br from-bd-green-900 via-bd-green-950 to-emerald-950" />
        {/* National Flag Rising Sun Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-96 h-96 bg-bd-red-600/25 rounded-full blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-24 w-96 h-96 bg-bd-green-500/20 rounded-full blur-3xl"
        />

        <div className="relative flex flex-col justify-center max-w-lg w-full">
          <div className="mb-6">
            <AppLogoMark size={64} />
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium w-fit">
            <span className="w-2 h-2 bg-bd-red-500 rounded-full animate-pulse" />
            <span>১ম–৫ম শ্রেণি • ১০০% অফলাইন ও লাইভ সিঙ্ক</span>
          </div>

          <h2 className="text-4xl font-heading font-bold mt-6 leading-tight">
            প্রাথমিক শিক্ষা ব্যবস্থাপনা
            <span className="block text-emerald-200 mt-1">
              সহজ, দ্রুত ও নির্ভরযোগ্য
            </span>
          </h2>

          <p className="text-white/75 mt-4 leading-relaxed">
            হাজিরা, নম্বর এন্ট্রি, FLN, MTR এবং সরকারি A4 ফলাফল কার্ড — সব এক
            প্ল্যাটফর্মে। মোবাইল ও কম্পিউটারে তাৎক্ষণিক ডেটা সিঙ্ক।
          </p>

          <div className="mt-8 space-y-3">
            <div className="flex items-center gap-3.5 rounded-2xl bg-white/10 border border-white/15 p-3.5">
              <div className="w-9 h-9 rounded-xl bg-bd-red-500/25 border border-bd-red-400/30 flex items-center justify-center shrink-0">
                <SyncLiveIcon size={18} className="text-rose-200" />
              </div>
              <div>
                <p className="font-heading font-bold text-sm text-white">
                  তাৎক্ষণিক অটো-সিঙ্ক
                </p>
                <p className="text-xs text-white/70">
                  কোনো সেভ বাটন ছাড়াই মোবাইল ও পিসিতে রিয়েলটাইম আপডেট
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3.5 rounded-2xl bg-white/10 border border-white/15 p-3.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0">
                <PrinterIcon size={18} className="text-emerald-200" />
              </div>
              <div>
                <p className="font-heading font-bold text-sm text-white">
                  সরকারি A4 প্রিন্ট ও Excel ইমপোর্ট
                </p>
                <p className="text-xs text-white/70">
                  ৩ প্রান্তিকের সমন্বিত ফলাফল কার্ড ও এক ক্লিকে প্রিন্ট
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
              <div className="text-xl font-heading font-bold">৫টি</div>
              <div className="text-xs text-white/70">শ্রেণি</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
              <div className="text-xl font-heading font-bold">∞</div>
              <div className="text-xs text-white/70">শিক্ষার্থী</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5">
              <div className="text-xl font-heading font-bold">০৳</div>
              <div className="text-xs text-white/70">আজীবন ফ্রি</div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
