import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircleIcon,
  AppLogo,
  ArrowLeftIcon,
  CheckCircleIcon,
  SearchIcon,
  ShieldCheckIcon,
} from "../components/atoms";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { CLASS_NAMES } from "../lib/classes";
import { toBn } from "../lib/numerals";
import { getSupabaseAuthConfig } from "../lib/supabaseAuth";

interface VerifyResult {
  readonly verified: boolean;
  readonly student_id?: string;
  readonly student_name?: string;
  readonly class_id?: number;
  readonly roll?: number;
  readonly school_name?: string;
  readonly school_upazila?: string;
  readonly school_district?: string;
  readonly attendance_percent?: number | null;
  readonly attendance_present_days?: number;
  readonly attendance_total_days?: number;
  readonly verified_at?: string;
  readonly reason?: string;
}

export default function VerifyCredential() {
  const { studentId: routeStudentId } = useParams<{ studentId?: string }>();
  const [searchParams] = useSearchParams();
  const initialCode = (
    routeStudentId ||
    searchParams.get("code") ||
    searchParams.get("id") ||
    ""
  ).trim();

  const [codeInput, setCodeInput] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState("");

  const runVerify = useCallback(async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) {
      setError("শিক্ষার্থীর আইডি বা যাচাই কোড লিখুন।");
      setResult(null);
      return;
    }
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const cfg = getSupabaseAuthConfig();
      if (!cfg) {
        setError("অনলাইন যাচাই সেবা এখন কনফিগার করা নেই।");
        return;
      }
      const res = await fetch(
        `${cfg.url}/rest/v1/rpc/verify_student_credential_public`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: cfg.anonKey,
            Authorization: `Bearer ${cfg.anonKey}`,
          },
          body: JSON.stringify({ p_student_id: clean }),
        },
      );
      if (!res.ok) {
        setError("যাচাই করতে সমস্যা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।");
        return;
      }
      const data = (await res.json()) as VerifyResult;
      setResult(data);
    } catch {
      setError("ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) {
      void runVerify(initialCode);
    }
  }, [initialCode, runVerify]);

  return (
    <div className="min-h-dvh w-full overflow-x-clip flex flex-col justify-between p-4 sm:p-6 lg:p-10 bg-gradient-to-br from-bd-green-50/40 via-white to-emerald-50/20 dark:from-slate-950 dark:via-slate-950 dark:to-bd-green-950/25">
      <div className="w-full max-w-xl mx-auto flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-text-secondary hover:text-bd-green-800 dark:hover:text-emerald-300 transition-colors py-2"
        >
          <ArrowLeftIcon size={15} />
          <span>হোম</span>
        </Link>
        <DarkModeToggle />
      </div>

      <main className="w-full max-w-xl mx-auto my-6 space-y-5">
        <div className="flex items-center justify-center">
          <AppLogo
            size={44}
            theme="dark"
            title="সরকারি প্রাথমিক শিক্ষা"
            subtitle="ডিজিটাল সনদ ও ফলাফল যাচাই পোর্টাল"
          />
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl shadow-bd-green-900/5 dark:shadow-black/30 p-6 sm:p-8 space-y-5">
          <div className="text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-bd-green-50 dark:bg-emerald-950/60 border border-bd-green-200 dark:border-emerald-800/60 text-bd-green-800 dark:text-emerald-300 text-xs font-heading font-bold">
              <ShieldCheckIcon size={14} />
              <span>নিরাপদ অনলাইন যাচাই</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-heading font-bold text-slate-900 dark:text-slate-100">
              সনদপত্র ও আইডি কার্ড যাচাই
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              QR স্ক্যান বা শিক্ষার্থী আইডি দিয়ে রেকর্ডের সত্যতা নিশ্চিত করুন (ব্যক্তিগত
              ফোন/ঠিকানা গোপন থাকে)।
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runVerify(codeInput);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <SearchIcon size={16} />
              </span>
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="শিক্ষার্থীর আইডি (যেমন: 1_5)"
                aria-label="শিক্ষার্থীর আইডি"
                className="w-full min-h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none focus:ring-4 focus:ring-bd-green-700/15"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-11 px-5 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-sm font-heading font-bold transition-colors disabled:opacity-60"
            >
              {loading ? "যাচাই হচ্ছে…" : "যাচাই করুন"}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 px-4 py-3 text-sm flex items-center gap-2"
            >
              <AlertCircleIcon size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && result.verified && (
            <div
              role="status"
              className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/70 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-heading font-bold text-base">
                <CheckCircleIcon
                  size={20}
                  className="text-emerald-600 dark:text-emerald-400 shrink-0"
                />
                <span>যাচাইকৃত ও বৈধ রেকর্ড</span>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-emerald-200/70 dark:border-slate-800">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    শিক্ষার্থীর নাম
                  </dt>
                  <dd className="font-heading font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {result.student_name}
                  </dd>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-emerald-200/70 dark:border-slate-800">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    শ্রেণি ও রোল
                  </dt>
                  <dd className="font-heading font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {result.class_id ? CLASS_NAMES[result.class_id] : "প্রাথমিক"}{" "}
                    • রোল {toBn(result.roll ?? 0)}
                  </dd>
                </div>
                <div className="sm:col-span-2 bg-white dark:bg-slate-900 rounded-xl p-3 border border-emerald-200/70 dark:border-slate-800">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    বিদ্যালয়
                  </dt>
                  <dd className="font-heading font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {result.school_name}
                  </dd>
                  {(result.school_upazila || result.school_district) && (
                    <dd className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {[result.school_upazila, result.school_district]
                        .filter(Boolean)
                        .join(", ")}
                    </dd>
                  )}
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-emerald-200/70 dark:border-slate-800">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    রেকর্ডকৃত উপস্থিতি
                  </dt>
                  <dd className="font-heading font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {result.attendance_total_days
                      ? `${toBn(result.attendance_present_days ?? 0)} / ${toBn(result.attendance_total_days)} দিন`
                      : typeof result.attendance_percent === "number"
                        ? `${toBn(result.attendance_percent)}%`
                        : "তথ্য হালনাগাদ হয়নি"}
                  </dd>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-emerald-200/70 dark:border-slate-800">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    যাচাই কোড
                  </dt>
                  <dd className="font-mono font-bold text-bd-green-800 dark:text-emerald-300 mt-0.5 break-all">
                    {result.student_id}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {result && !result.verified && (
            <div
              role="alert"
              className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 p-4 text-sm flex items-start gap-2.5"
            >
              <AlertCircleIcon size={18} className="shrink-0 mt-0.5" />
              <div>
                <p className="font-heading font-bold">
                  কোনো বৈধ রেকর্ড পাওয়া যায়নি
                </p>
                <p className="text-xs mt-1">
                  কোডটি সঠিকভাবে লিখুন অথবা সংশ্লিষ্ট বিদ্যালয় কর্তৃপক্ষের সাথে যোগাযোগ
                  করুন।
                </p>
              </div>
            </div>
          )}
        </div>
      </main>

      <div className="w-full max-w-xl mx-auto text-center text-xs text-slate-500 dark:text-slate-400">
        সরকারি প্রাথমিক শিক্ষা পোর্টাল (BD-GPS) • নিরাপদ পাবলিক ভেরিফিকেশন
      </div>
    </div>
  );
}
