import { useState, useEffect, useRef } from "react";
import {
  Link,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../db/schema";
import { getSupabaseAuthConfig } from "../lib/supabaseAuth";
import { isFirstRunSetup } from "../lib/localAuth";
import { reportError } from "../lib/errorReporter";
import {
  AlertCircleIcon,
  AppLogo,
  AppLogoMark,
  ArrowLeftIcon,
  ArrowRightIcon,
  BuildingIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  ShieldCheckIcon,
  UserIcon,
} from "../components/atoms";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { sanitizeReturnUrl } from "../lib/navigation";

export default function Signup() {
  const [mode, setMode] = useState<"join_school" | "create_school">(
    "join_school",
  );
  const [fullName, setFullName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [newSchoolName, setNewSchoolName] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [upazila, setUpazila] = useState("");
  const [district, setDistrict] = useState("");
  const [existingSchoolName, setExistingSchoolName] = useState<string | null>(
    null,
  );
  const [directorySchools, setDirectorySchools] = useState<
    Array<{ id: string; name: string; upazila: string; district: string }>
  >([]);
  const [schoolSearch, setSchoolSearch] = useState("");
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [firstRunSetup, setFirstRunSetup] = useState<boolean>(
    () => !getSupabaseAuthConfig(),
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const inviteSchoolParam = (searchParams.get("school") || "").trim();

  useEffect(() => {
    if (inviteSchoolParam) {
      setMode("join_school");
      setSchoolCode(inviteSchoolParam);
    }
  }, [inviteSchoolParam]);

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
        setFirstRunSetup(getSupabaseAuthConfig() ? false : firstRun);
        if (schName) {
          setExistingSchoolName(schName);
          setSchoolName(schName);
        }
        const sbCfg = getSupabaseAuthConfig();
        if (sbCfg) {
          if (active) setDirectoryLoading(true);
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 4500);
          try {
            const resp = await fetch(
              `${sbCfg.url}/rest/v1/rpc/list_active_schools_public`,
              {
                method: "POST",
                headers: {
                  apikey: sbCfg.anonKey,
                  Authorization: `Bearer ${sbCfg.anonKey}`,
                  "Content-Type": "application/json",
                },
                body: "{}",
                signal: ctrl.signal,
              },
            );
            if (resp.ok) {
              const data: unknown = await resp.json();
              if (active && Array.isArray(data)) {
                setDirectorySchools(
                  data as Array<{
                    id: string;
                    name: string;
                    upazila: string;
                    district: string;
                  }>,
                );
              }
            }
          } catch {
            // Non-fatal offline fallback
          } finally {
            clearTimeout(timer);
            if (active) setDirectoryLoading(false);
          }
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

  const passStrength =
    password.length === 0
      ? 0
      : password.length < 6
        ? 1
        : password.length < 10
          ? 2
          : 3;

  const isCreateMode = !firstRunSetup && mode === "create_school";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const effectiveSchoolName = isCreateMode
      ? newSchoolName
      : (existingSchoolName ?? schoolName);
    const missingJoinCode =
      !firstRunSetup &&
      !isCreateMode &&
      directorySchools.length > 0 &&
      !schoolCode.trim();
    const missingSchool =
      ((firstRunSetup || isCreateMode) && !effectiveSchoolName.trim()) ||
      missingJoinCode;
    const missingName = !fullName.trim();
    const missingEmail = !email.trim();
    const shortPassword = password.length < 6;

    if (missingSchool || missingName || missingEmail || !password) {
      setError("আবশ্যিক (*) চিহ্নিত ফিল্ডগুলো পূরণ করুন");
      const firstInvalidId = missingSchool
        ? isCreateMode
          ? "signup-new-school"
          : missingJoinCode
            ? "signup-school-select"
            : "signup-school"
        : missingName
          ? "signup-fullname"
          : missingEmail
            ? "signup-email"
            : "signup-password";
      document.getElementById(firstInvalidId)?.focus();
      return;
    }
    if (shortPassword) {
      setError("পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে");
      document.getElementById("signup-password")?.focus();
      return;
    }
    setError("");
    setSuccess("");
    setBusy(true);
    const { error, pendingApproval, emailVerificationRequired, schoolId } =
      await signUp(
        email,
        password,
        fullName,
        effectiveSchoolName,
        firstRunSetup
          ? undefined
          : isCreateMode
            ? {
                mode: "create_school",
                upazila: upazila.trim() || undefined,
                district: district.trim() || undefined,
              }
            : {
                mode: "join_school",
                schoolCode: schoolCode.trim() || undefined,
              },
      );
    if (error) {
      const msg = error.message || "";
      setError(msg || "সাইন আপ ব্যর্থ হয়েছে। পরে আবার চেষ্টা করুন।");
      setBusy(false);
    } else if (emailVerificationRequired) {
      setBusy(false);
      const normalizedEmail = email.trim().toLowerCase();
      setSuccess(
        isCreateMode
          ? `নতুন বিদ্যালয় তৈরি হয়েছে (কোড: ${schoolId ?? ""})! আপনার ইমেইলে ভেরিফিকেশন লিংক পাঠানো হয়েছে — ভেরিফাই করলেই সরাসরি লগইন পেইজে নিয়ে যাবে।`
          : pendingApproval
            ? "অ্যাকাউন্ট তৈরি হয়েছে! ইমেইলের ভেরিফিকেশন লিংক নিশ্চিত করুন ও অ্যাডমিন অনুমোদনের পর লগইন করুন।"
            : "অ্যাকাউন্ট তৈরি হয়েছে! আপনার ইমেইলে ভেরিফিকেশন লিংক পাঠানো হয়েছে — ভেরিফাই করলেই সরাসরি লগইন পেইজে নিয়ে যাবে।",
      );
      const loginParams = new URLSearchParams({
        verifyPending: "1",
        email: normalizedEmail,
      });
      if (isCreateMode && schoolId) {
        loginParams.set("schoolCode", schoolId);
      }
      timer.current = setTimeout(() => {
        void navigate(`/login?${loginParams.toString()}`, { replace: true });
      }, 1800);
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
        isCreateMode
          ? `নতুন বিদ্যালয় চালু হয়েছে! আপনার স্কুল কোড: ${schoolId ?? ""} — ড্যাশবোর্ডে নিয়ে যাচ্ছি…`
          : firstRunSetup
            ? "প্রধান অ্যাডমিন সেটআপ সম্পন্ন! ড্যাশবোর্ডে নিয়ে যাচ্ছি…"
            : "রেজিস্ট্রেশন সফল! গন্তব্যে নিয়ে যাচ্ছি…",
      );
      timer.current = setTimeout(() => {
        void navigate(destination, { replace: true });
      }, 1000);
    }
  }

  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-2 bg-surface dark:bg-slate-950">
      {/* Left — Flagship Registration Stage */}
      <main className="relative flex flex-col justify-between p-4 sm:p-6 lg:p-8 bg-gradient-to-br from-bd-green-50/40 via-white to-bd-red-50/20 dark:from-slate-950 dark:via-slate-950 dark:to-bd-green-950/25">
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
        <div className="w-full max-w-md mx-auto my-4">
          <div className="mb-4">
            <AppLogo
              size={42}
              theme="dark"
              title="সরকারি প্রাথমিক শিক্ষা"
              subtitle="BD-GPS ডিজিটাল পোর্টাল"
            />
          </div>

          <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/90 dark:border-slate-800 shadow-xl shadow-bd-green-900/5 dark:shadow-black/30">
            <div className="p-5 sm:p-7">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-bd-green-50 dark:bg-emerald-950/50 border border-bd-green-200 dark:border-emerald-800/60 text-bd-green-800 dark:text-emerald-300 text-xs font-heading font-semibold mb-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-bd-red-500" />
                <span>
                  {firstRunSetup
                    ? "প্রধান অ্যাডমিন সেটআপ"
                    : isCreateMode
                      ? "নতুন বিদ্যালয় পোর্টাল চালু"
                      : "সহকারী শিক্ষক নিবন্ধন"}
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl font-heading font-bold text-gray-900 dark:text-slate-100 leading-snug">
                {firstRunSetup
                  ? "প্রথমবার অ্যাডমিন সেটআপ"
                  : isCreateMode
                    ? "নতুন বিদ্যালয় নিবন্ধন"
                    : "শিক্ষক অ্যাকাউন্ট তৈরি"}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                {firstRunSetup
                  ? "বিদ্যালয়ের প্রথম প্রধান অ্যাডমিন অ্যাকাউন্ট সেটআপ করুন"
                  : isCreateMode
                    ? "নিজস্ব ডাটাবেস ও ইউনিক স্কুল কোডসহ নতুন বিদ্যালয় চালু করুন"
                    : "বিদ্যমান বিদ্যালয়ে যোগ দিন — অ্যাডমিন অনুমোদনের পর সক্রিয় হবে"}
              </p>

              {/* Multi-School Mode Toggle (shown once primary school exists) */}
              {!firstRunSetup && (
                <div
                  role="tablist"
                  aria-label="নিবন্ধনের ধরন"
                  className="mt-4 grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!isCreateMode}
                    onClick={() => {
                      setMode("join_school");
                      setError("");
                      setSubmitted(false);
                    }}
                    className={`min-h-11 rounded-xl px-2.5 py-2 text-xs font-heading font-bold transition-colors ${
                      !isCreateMode
                        ? "bg-bd-green-800 text-white shadow-sm"
                        : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                    }`}
                  >
                    বিদ্যমান বিদ্যালয়ে যোগ দিন
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isCreateMode}
                    onClick={() => {
                      setMode("create_school");
                      setError("");
                      setSubmitted(false);
                    }}
                    className={`min-h-11 rounded-xl px-2.5 py-2 text-xs font-heading font-bold transition-colors ${
                      isCreateMode
                        ? "bg-bd-green-800 text-white shadow-sm"
                        : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                    }`}
                  >
                    নতুন বিদ্যালয় চালু করুন
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-4 rounded-2xl bg-red-50 dark:bg-rose-950/40 border border-red-300 dark:border-rose-900/60 text-red-900 dark:text-rose-200 text-sm px-4 py-3 flex items-center gap-2.5"
                >
                  <AlertCircleIcon
                    size={16}
                    className="text-bd-red-600 dark:text-rose-400 shrink-0"
                  />
                  <span className="font-medium">{error}</span>
                </div>
              )}

              {success && (
                <div
                  role="status"
                  className="mt-4 rounded-2xl bg-bd-green-50 dark:bg-emerald-950/40 border border-bd-green-200 dark:border-emerald-800 text-bd-green-900 dark:text-emerald-200 text-sm px-4 py-3 font-medium"
                >
                  {success}
                </div>
              )}

              {/* Institutional Role Status Callout */}
              <div className="mt-4 rounded-2xl bg-emerald-50 dark:bg-slate-800 text-bd-green-950 dark:text-white p-3.5 flex gap-3 items-start border border-emerald-200 dark:border-slate-700">
                <div className="w-8 h-8 rounded-xl bg-bd-green-700 flex items-center justify-center shrink-0">
                  <CheckIcon size={16} className="text-white" />
                </div>
                <div className="text-xs sm:text-sm min-w-0">
                  <p className="font-heading font-bold">
                    {firstRunSetup || isCreateMode
                      ? "তাৎক্ষণিক প্রধান অ্যাডমিন অ্যাক্সেস"
                      : "অ্যাডমিন অনুমোদন ভিত্তিক শিক্ষক অ্যাক্সেস"}
                  </p>
                  <p className="text-bd-green-900/80 dark:text-emerald-100/80 text-xs mt-0.5">
                    {isCreateMode
                      ? "সম্পূর্ণ আলাদা স্কুল কোড ও ডাটাবেস তৈরি হবে — অন্য বিদ্যালয়ের ডেটা মিশবে না"
                      : firstRunSetup
                        ? "সেটআপ → তাৎক্ষণিক অ্যাডমিন লগইন → ড্যাশবোর্ড"
                        : "নিবন্ধনের পর অ্যাডমিন ড্যাশবোর্ড থেকে অনুমোদন করতে হবে"}
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => void onSubmit(e)}
                className="mt-4 space-y-3"
                noValidate
              >
                {isCreateMode ? (
                  <>
                    <div>
                      <label
                        htmlFor="signup-new-school"
                        className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                      >
                        নতুন বিদ্যালয়ের নাম *
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                          <BuildingIcon size={16} />
                        </span>
                        <input
                          id="signup-new-school"
                          name="newSchoolName"
                          type="text"
                          value={newSchoolName}
                          onChange={(e) => setNewSchoolName(e.target.value)}
                          required
                          aria-invalid={submitted && !newSchoolName.trim()}
                          className={`w-full min-h-11 rounded-xl border ${submitted && !newSchoolName.trim() ? "border-2 border-bd-red-600 ring-2 ring-bd-red-500/20 focus:border-bd-red-600 focus:ring-bd-red-500/25" : "border-gray-300 dark:border-slate-700 focus:border-bd-green-700 focus:ring-bd-green-700/15"} bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 pl-10 pr-3.5 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:outline-none focus:ring-4 transition-[border-color,box-shadow]`}
                          placeholder="যেমন: মটরা সরকারি প্রাথমিক বিদ্যালয়"
                        />
                      </div>
                      {submitted && !newSchoolName.trim() && (
                        <p className="mt-1.5 text-xs font-medium text-bd-red-700 dark:text-rose-400">
                          নতুন বিদ্যালয়ের নাম লিখুন
                        </p>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="signup-upazila"
                          className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                        >
                          উপজেলা (ঐচ্ছিক)
                        </label>
                        <input
                          id="signup-upazila"
                          name="upazila"
                          type="text"
                          value={upazila}
                          onChange={(e) => setUpazila(e.target.value)}
                          className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 px-3.5 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]"
                          placeholder="কালাই"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="signup-district"
                          className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                        >
                          জেলা (ঐচ্ছিক)
                        </label>
                        <input
                          id="signup-district"
                          name="district"
                          type="text"
                          value={district}
                          onChange={(e) => setDistrict(e.target.value)}
                          className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 px-3.5 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]"
                          placeholder="জয়পুরহাট"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {firstRunSetup && !existingSchoolName ? (
                      <div>
                        <label
                          htmlFor="signup-school"
                          className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                        >
                          বিদ্যালয়ের নাম *
                        </label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                            <BuildingIcon size={16} />
                          </span>
                          <input
                            id="signup-school"
                            name="schoolName"
                            type="text"
                            value={schoolName}
                            onChange={(e) => setSchoolName(e.target.value)}
                            required
                            className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 pl-10 pr-3.5 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]"
                            placeholder="বিদ্যালয়ের নাম লিখুন"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {directoryLoading &&
                          directorySchools.length === 0 &&
                          !inviteSchoolParam && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              সক্রিয় বিদ্যালয়ের তালিকা লোড হচ্ছে…
                            </p>
                          )}
                        {directorySchools.length > 0 && !inviteSchoolParam && (
                          <div>
                            <label
                              htmlFor="signup-school-select"
                              className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                            >
                              আপনার বিদ্যালয় নির্বাচন করুন
                            </label>
                            {directorySchools.length > 6 && (
                              <input
                                type="search"
                                value={schoolSearch}
                                onChange={(e) =>
                                  setSchoolSearch(e.target.value)
                                }
                                aria-label="বিদ্যালয় খুঁজুন"
                                placeholder="বিদ্যালয়ের নাম বা উপজেলা লিখে খুঁজুন..."
                                className="w-full min-h-10 mb-1.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 px-3 py-1.5 text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none"
                              />
                            )}
                            <select
                              id="signup-school-select"
                              value={
                                directorySchools.some(
                                  (s) => s.id === schoolCode.trim(),
                                )
                                  ? schoolCode.trim()
                                  : ""
                              }
                              onChange={(e) => {
                                const pickedId = e.target.value;
                                setSchoolCode(pickedId);
                                const found = directorySchools.find(
                                  (s) => s.id === pickedId,
                                );
                                if (found) setSchoolName(found.name);
                              }}
                              className="w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 px-3.5 py-2 text-base sm:text-sm focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15"
                            >
                              <option value="">
                                — তালিকা থেকে বিদ্যালয় বেছে নিন অথবা নিচে কোড
                                লিখুন —
                              </option>
                              {directorySchools
                                .filter((s) => {
                                  const q = schoolSearch.trim().toLowerCase();
                                  if (!q) return true;
                                  return (
                                    s.name.toLowerCase().includes(q) ||
                                    s.upazila.toLowerCase().includes(q) ||
                                    s.district.toLowerCase().includes(q) ||
                                    s.id.toLowerCase().includes(q)
                                  );
                                })
                                .map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                    {s.upazila ? ` (${s.upazila})` : ""} — [
                                    {s.id}]
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="signup-school-code"
                            className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                          >
                            স্কুল কোড{" "}
                            {inviteSchoolParam
                              ? "(ইনভাইট লিংক থেকে সংযুক্ত)"
                              : "(নির্দিষ্ট বিদ্যালয়ের জন্য)"}
                          </label>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                              <BuildingIcon size={16} />
                            </span>
                            <input
                              id="signup-school-code"
                              name="schoolCode"
                              type="text"
                              value={schoolCode}
                              readOnly={Boolean(inviteSchoolParam)}
                              onChange={(e) => setSchoolCode(e.target.value)}
                              className={`w-full min-h-11 rounded-xl border border-gray-300 dark:border-slate-700 pl-10 pr-3.5 py-2 text-base sm:text-sm font-mono placeholder:font-sans placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow] ${
                                inviteSchoolParam
                                  ? "bg-emerald-50/70 dark:bg-slate-800/60 text-bd-green-900 dark:text-emerald-200 cursor-not-allowed"
                                  : "bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100"
                              }`}
                              placeholder="যেমন: school বা sch-k7m4p9"
                            />
                          </div>
                          {(() => {
                            const matched = directorySchools.find(
                              (s) => s.id === schoolCode.trim(),
                            );
                            if (matched) {
                              return (
                                <p className="mt-1 text-xs font-semibold text-bd-green-800 dark:text-emerald-400">
                                  ✓ নির্বাচিত বিদ্যালয়: {matched.name}
                                  {matched.upazila
                                    ? `, ${matched.upazila}`
                                    : ""}
                                </p>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label
                    htmlFor="signup-fullname"
                    className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                  >
                    {firstRunSetup || isCreateMode
                      ? "প্রধান শিক্ষক / অ্যাডমিনের নাম *"
                      : "শিক্ষকের নাম *"}
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                      <UserIcon size={16} />
                    </span>
                    <input
                      id="signup-fullname"
                      name="fullName"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      aria-invalid={submitted && !fullName.trim()}
                      autoComplete="name"
                      className={`w-full min-h-11 rounded-xl border ${submitted && !fullName.trim() ? "border-2 border-bd-red-600 ring-2 ring-bd-red-500/20" : "border-gray-300 dark:border-slate-700"} bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 pl-10 pr-3.5 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]`}
                      placeholder="মোঃ কামরুল হাসান"
                    />
                  </div>
                  {submitted && !fullName.trim() && (
                    <p className="mt-1.5 text-xs font-medium text-bd-red-700 dark:text-rose-400">
                      আপনার পূর্ণ নাম লিখুন
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="signup-email"
                    className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                  >
                    ইমেইল *
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                      <MailIcon size={16} />
                    </span>
                    <input
                      id="signup-email"
                      name="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      aria-invalid={submitted && !email.trim()}
                      autoComplete="email"
                      className={`w-full min-h-11 rounded-xl border ${submitted && !email.trim() ? "border-2 border-bd-red-600 ring-2 ring-bd-red-500/20" : "border-gray-300 dark:border-slate-700"} bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 pl-10 pr-3.5 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]`}
                      placeholder={
                        isCreateMode || firstRunSetup
                          ? "admin@school.edu.bd"
                          : "teacher@school.edu.bd"
                      }
                    />
                  </div>
                  {submitted && !email.trim() && (
                    <p className="mt-1.5 text-xs font-medium text-bd-red-700 dark:text-rose-400">
                      সঠিক ইমেইল ঠিকানা লিখুন
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-sm font-heading font-semibold text-gray-800 dark:text-slate-200 mb-1"
                  >
                    পাসওয়ার্ড *
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400">
                      <LockIcon size={16} />
                    </span>
                    <input
                      id="signup-password"
                      name="password"
                      type={showPass ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      aria-invalid={submitted && password.length < 6}
                      autoComplete="new-password"
                      className={`w-full min-h-11 rounded-xl border ${submitted && password.length < 6 ? "border-2 border-bd-red-600 ring-2 ring-bd-red-500/20" : "border-gray-300 dark:border-slate-700"} bg-white dark:bg-slate-800/90 text-gray-900 dark:text-slate-100 pl-10 pr-24 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15 transition-[border-color,box-shadow]`}
                      placeholder="কমপক্ষে ৬ অক্ষর"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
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

                  {/* Subtle Password Strength Indicator */}
                  {passStrength > 0 && (
                    <div
                      aria-hidden="true"
                      className="mt-1.5 grid grid-cols-3 gap-1.5"
                    >
                      <div
                        className={`h-1 rounded-full ${
                          passStrength >= 1
                            ? passStrength === 1
                              ? "bg-bd-red-500"
                              : "bg-bd-green-600"
                            : "bg-gray-200 dark:bg-slate-700"
                        }`}
                      />
                      <div
                        className={`h-1 rounded-full ${
                          passStrength >= 2
                            ? "bg-bd-green-600"
                            : "bg-gray-200 dark:bg-slate-700"
                        }`}
                      />
                      <div
                        className={`h-1 rounded-full ${
                          passStrength >= 3
                            ? "bg-bd-green-700"
                            : "bg-gray-200 dark:bg-slate-700"
                        }`}
                      />
                    </div>
                  )}

                  {submitted && password.length < 6 ? (
                    <p className="mt-1.5 text-xs font-medium text-bd-red-700 dark:text-rose-400">
                      কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      নিরাপদ এনক্রিপ্টেড পাসওয়ার্ড — অফলাইন ও অনলাইনে সুরক্ষিত
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-bd-green-800 text-white py-2.5 text-sm sm:text-base font-heading font-bold hover:bg-bd-green-900 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-bd-green-900/15"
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
                    <>
                      <span>
                        {isCreateMode
                          ? "বিদ্যালয় ও অ্যাকাউন্ট তৈরি"
                          : "অ্যাকাউন্ট তৈরি"}
                      </span>
                      <ArrowRightIcon size={16} />
                    </>
                  )}
                </button>
              </form>

              <p className="mt-4 text-center text-sm text-gray-700 dark:text-slate-300">
                ইতিমধ্যে অ্যাকাউন্ট আছে?{" "}
                <Link
                  to={`/login${rawReturn ? `?returnTo=${encodeURIComponent(rawReturn)}` : ""}`}
                  className="font-heading font-bold text-bd-green-800 dark:text-emerald-400 underline hover:text-bd-green-900 dark:hover:text-emerald-300"
                >
                  লগইন করুন
                </Link>
              </p>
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

      {/* Right — Bangladesh National Heritage Onboarding Panel (Desktop) */}
      <aside className="hidden lg:flex items-center justify-center bg-bd-green-950 text-white relative overflow-hidden p-12">
        <div className="absolute inset-0 bg-gradient-to-br from-bd-green-900 via-bd-green-950 to-emerald-950" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-96 h-96 bg-bd-red-600/25 rounded-full blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 bg-bd-green-500/20 rounded-full blur-3xl"
        />

        <div className="relative flex flex-col justify-center max-w-lg w-full">
          <div className="mb-6">
            <AppLogoMark size={64} />
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium w-fit">
            <span className="w-2 h-2 bg-bd-red-500 rounded-full animate-pulse" />
            <span>সরকারি প্রাথমিক বিদ্যালয় • দ্রুত সেটআপ</span>
          </div>

          <h2 className="text-3xl xl:text-4xl font-heading font-bold mt-6 leading-snug">
            ৫ শ্রেণি, <span className="text-emerald-200">একটি স্মার্ট পোর্টাল</span>
          </h2>
          <p className="text-white/80 mt-4 leading-relaxed">
            ১ম থেকে ৫ম — সব শ্রেণি, সব বিষয়, হাজিরা ও মূল্যায়ন এক ক্লিকে।
            CSV/Excel/JSON থেকে ইমপোর্ট অথবা সরাসরি এন্ট্রি।
          </p>

          <div className="mt-8 space-y-3.5">
            <div className="flex items-center gap-3.5 rounded-2xl bg-white/10 border border-white/15 p-3.5 text-sm">
              <span className="w-8 h-8 rounded-xl bg-bd-green-700 border border-emerald-400/30 flex items-center justify-center text-xs font-heading font-bold shrink-0">
                ০১
              </span>
              <span>স্কুল ও প্রধান শিক্ষক অ্যাকাউন্ট তৈরি — ১০ সেকেন্ডে</span>
            </div>
            <div className="flex items-center gap-3.5 rounded-2xl bg-white/10 border border-white/15 p-3.5 text-sm">
              <span className="w-8 h-8 rounded-xl bg-bd-red-600 border border-rose-400/30 flex items-center justify-center text-xs font-heading font-bold shrink-0">
                ০২
              </span>
              <span>শিক্ষার্থী যোগ — হাতে অথবা Excel/CSV ফাইল থেকে</span>
            </div>
            <div className="flex items-center gap-3.5 rounded-2xl bg-white/10 border border-white/15 p-3.5 text-sm">
              <span className="w-8 h-8 rounded-xl bg-bd-green-700 border border-emerald-400/30 flex items-center justify-center text-xs font-heading font-bold shrink-0">
                ০৩
              </span>
              <span>হাজিরা, নম্বর ও A4 ফলাফল কার্ড — অফলাইন ও লাইভ সিঙ্ক</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
