import { useState, useEffect, useRef } from "react";
import {
  Link,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../db/schema";
import { isFirstRunSetup } from "../lib/localAuth";
import { reportError } from "../lib/errorReporter";
import { AppLogo } from "../components/atoms";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { AlertCircleIcon, CheckIcon } from "../components/atoms";
import { sanitizeReturnUrl } from "../lib/navigation";

export default function Signup() {
  const [fullName, setFullName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [existingSchoolName, setExistingSchoolName] = useState<string | null>(
    null,
  );
  const [firstRunSetup, setFirstRunSetup] = useState<boolean>(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const firstRun = await isFirstRunSetup();
        let schName = "";
        try {
          const sch = await db.school.get("school");
          schName = sch?.name?.trim() || "";
        } catch (schoolErr) {
          reportError(schoolErr, "Signup.schoolLookup");
        }
        if (!active) return;
        setFirstRunSetup(firstRun);
        if (schName) {
          setExistingSchoolName(schName);
          setSchoolName(schName);
        }
      } catch (err) {
        reportError(err, "Signup.isFirstRunSetup");
      }
    })();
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
  const destination = sanitizeReturnUrl(rawReturn || statePath, "/app");

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const effectiveSchoolName = existingSchoolName ?? schoolName;
    if (
      !fullName.trim() ||
      (firstRunSetup && !effectiveSchoolName.trim()) ||
      !email.trim() ||
      !password
    ) {
      setError("সব ফিল্ড পূরণ করুন");
      return;
    }
    if (password.length < 6) {
      setError("পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে");
      return;
    }
    setError("");
    setSuccess("");
    setBusy(true);
    const { error, pendingApproval } = await signUp(
      email,
      password,
      fullName,
      effectiveSchoolName,
    );
    if (error) {
      const msg = error.message || "";
      setError(msg || "সাইন আপ ব্যর্থ হয়েছে। পরে আবার চেষ্টা করুন।");
      setBusy(false);
    } else if (pendingApproval) {
      setBusy(false);
      setSuccess(
        "শিক্ষক অ্যাকাউন্ট তৈরি হয়েছে! অ্যাডমিন অনুমোদনের পর লগইন করতে পারবেন।",
      );
      timer.current = setTimeout(() => {
        void navigate("/login", { replace: true });
      }, 1500);
    } else {
      setSuccess(
        firstRunSetup
          ? "প্রধান অ্যাডমিন সেটআপ সম্পন্ন! ড্যাশবোর্ডে নিয়ে যাচ্ছি…"
          : "রেজিস্ট্রেশন সফল! গন্তব্যে নিয়ে যাচ্ছি…",
      );
      timer.current = setTimeout(() => {
        void navigate(destination, { replace: true });
      }, 800);
    }
  }

  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-2">
      <main className="flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-gray-50 via-white to-emerald-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20">
        <div className="w-full max-w-md">
          <div className="flex items-center justify-between gap-3 mb-4">
            <AppLogo size={40} theme="dark" subtitle="১-৫ শ্রেণি • স্কুল পোর্টাল" />
            <DarkModeToggle />
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-[1.5rem] border border-gray-200 dark:border-slate-800 shadow-xl shadow-gray-900/5 dark:shadow-black/20 p-4 sm:p-5">
            <h1 className="text-xl sm:text-2xl font-heading font-bold text-gray-900 dark:text-slate-100 leading-snug">
              {firstRunSetup ? "প্রথমবার অ্যাডমিন সেটআপ" : "শিক্ষক অ্যাকাউন্ট তৈরি"}
            </h1>
            <p className="text-sm text-slate-700 dark:text-slate-300 mt-1.5">
              {firstRunSetup
                ? "বিদ্যালয়ের প্রথম প্রধান অ্যাডমিন অ্যাকাউন্ট সেটআপ করুন"
                : "সহকারী শিক্ষক নিবন্ধন — অ্যাডমিন অনুমোদনের পর সক্রিয় হবে"}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-2xl bg-red-50 dark:bg-rose-950/30 border border-red-300 dark:border-rose-900/50 text-red-900 dark:text-rose-200 text-sm px-4 py-3 flex items-center gap-2.5"
              >
                <AlertCircleIcon
                  size={16}
                  className="text-red-700 dark:text-rose-400 shrink-0"
                />
                <span className="font-medium">{error}</span>
              </div>
            )}
            {success && (
              <div
                role="status"
                className="mt-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm px-4 py-3"
              >
                {success}
              </div>
            )}

            <div className="mt-3 rounded-2xl bg-gray-900 dark:bg-slate-800 text-white p-3 flex gap-3 items-start">
              <div className="w-8 h-8 rounded-xl bg-bd-green-700 flex items-center justify-center shrink-0">
                <CheckIcon size={16} className="text-white" />
              </div>
              <div className="text-sm min-w-0">
                <p className="font-semibold">
                  {firstRunSetup
                    ? "কোনো ইমেইল ভেরিফিকেশন নেই"
                    : "অ্যাডমিন অনুমোদন ভিত্তিক শিক্ষক অ্যাক্সেস"}
                </p>
                <p className="text-white/80 text-xs mt-0.5">
                  {firstRunSetup
                    ? "সেটআপ → তাৎক্ষণিক অ্যাডমিন লগইন → ড্যাশবোর্ড"
                    : "নিবন্ধনের পর অ্যাডমিন ড্যাশবোর্ড থেকে অনুমোদন করতে হবে"}
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => void onSubmit(e)}
              className="mt-3 space-y-2.5"
              noValidate
            >
              <div>
                <label
                  htmlFor="signup-school"
                  className="block text-sm font-semibold text-gray-800 dark:text-slate-200 mb-1"
                >
                  স্কুলের নাম {firstRunSetup && !existingSchoolName ? "*" : ""}
                </label>
                {existingSchoolName ? (
                  <input
                    id="signup-school"
                    type="text"
                    value={existingSchoolName}
                    readOnly
                    className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60 text-gray-800 dark:text-slate-200 px-3.5 py-2 text-base sm:text-sm"
                  />
                ) : (
                  <input
                    id="signup-school"
                    type="text"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    required={firstRunSetup}
                    className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 px-3.5 py-2 text-base sm:text-sm placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/20 transition-all"
                    placeholder="বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"
                  />
                )}
              </div>
              <div>
                <label
                  htmlFor="signup-fullname"
                  className="block text-sm font-semibold text-gray-800 dark:text-slate-200 mb-1"
                >
                  {firstRunSetup
                    ? "প্রধান শিক্ষক / অ্যাডমিনের নাম *"
                    : "শিক্ষকের নাম *"}
                </label>
                <input
                  id="signup-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 px-3.5 py-2 text-base sm:text-sm placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/20 transition-all"
                  placeholder="মোঃ কামরুল হাসান"
                />
              </div>
              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-sm font-semibold text-gray-800 dark:text-slate-200 mb-1"
                >
                  ইমেইল *
                </label>
                <input
                  id="signup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 px-3.5 py-2 text-base sm:text-sm placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/20 transition-all"
                  placeholder="admin@school.edu.bd"
                />
              </div>
              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-sm font-semibold text-gray-800 dark:text-slate-200 mb-1"
                >
                  পাসওয়ার্ড *
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 px-3.5 py-2 pr-20 text-base sm:text-sm placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/20 transition-all"
                    placeholder="কমপক্ষে ৬ অক্ষর"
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
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  লোকালি PBKDF2 হ্যাশ — কোথাও পাঠানো হয় না
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-bd-green-800 text-white py-2.5 text-sm font-semibold hover:bg-bd-green-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg shadow-bd-green-900/10"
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
                    <span>তৈরি হচ্ছে…</span>
                  </>
                ) : (
                  <span>অ্যাকাউন্ট তৈরি →</span>
                )}
              </button>
            </form>

            <p className="mt-4 text-center text-sm text-gray-700 dark:text-slate-300">
              ইতিমধ্যে আছে?{" "}
              <Link
                to={`/login${rawReturn ? `?returnTo=${encodeURIComponent(rawReturn)}` : ""}`}
                className="font-bold text-gray-950 dark:text-emerald-400 underline hover:text-bd-green-800 dark:hover:text-emerald-300"
              >
                লগইন করুন
              </Link>
            </p>
          </div>

          <p className="mt-4 text-center text-xs text-slate-700 dark:text-slate-300 font-medium">
            নিরাপদ অফলাইন স্কুল পোর্টাল
          </p>
        </div>
      </main>

      <div className="hidden lg:flex items-center justify-center bg-gray-900 text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-900 via-gray-900 to-teal-900" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-emerald-600 rounded-full blur-[100px] opacity-20" />
        <div className="relative flex flex-col justify-center p-12 max-w-lg w-full">
          <h2 className="text-3xl xl:text-4xl font-heading font-bold leading-snug">
            ৫ ক্লাস, <span className="text-emerald-200">এক অ্যাপ</span>
          </h2>
          <p className="text-white/80 mt-4 leading-relaxed">
            ১ম থেকে ৫ম — সব ক্লাস, সব বিষয়, সব শিক্ষার্থী — এক ক্লিকে।
            CSV/Excel/JSON থেকে ইমপোর্ট বা হাতে লিখুন।
          </p>
          <div className="mt-8 space-y-3">
            <div className="flex items-center gap-3 text-sm">
              <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center text-xs font-semibold shrink-0">
                1
              </span>
              স্কুল + শিক্ষক তৈরি — ১০ সেকেন্ড
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center text-xs font-semibold shrink-0">
                2
              </span>
              শিক্ষার্থী যোগ — হাতে বা ফাইল থেকে
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center text-xs font-semibold shrink-0">
                3
              </span>
              ফলাফল → GPA → প্রিন্ট — অফলাইন
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
