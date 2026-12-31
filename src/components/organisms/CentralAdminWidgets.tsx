import { useMemo } from "react";
import { toBn } from "../../lib/numerals";
import { isPrimaryAdminEmail } from "../../lib/localAuth";
export interface CentralAdminSchoolSummary {
  readonly id: string;
  readonly name: string;
  readonly is_suspended: boolean;
  readonly student_count: number;
  readonly photo_count?: number;
  readonly media_kb?: number;
  readonly user_count?: number;
  readonly attendance_count?: number;
  readonly fln_count?: number;
  readonly mtr_count?: number;
}

export interface CentralAdminUserSummary {
  readonly school_id?: string;
  readonly email?: string;
  readonly role:
    "admin" | "head_teacher" | "headteacher" | "teacher" | "viewer";
  readonly approved: boolean;
}

export interface CentralAdminOverviewSummary {
  readonly source: "cloud" | "local";
  readonly telemetry: {
    readonly active_schools: number;
    readonly total_students: number;
    readonly realtime_tables: number;
    readonly database_size_mb?: number;
  };
  readonly schools: readonly CentralAdminSchoolSummary[];
  readonly users: readonly CentralAdminUserSummary[];
}

export interface CentralAdminWidgetsProps {
  readonly overview: CentralAdminOverviewSummary | null;
  readonly deadLetterCount: number;
  readonly busy: boolean;
  readonly onJumpPendingUsers: () => void;
  readonly onBulkApprovePending: () => void;
  readonly onInspectSchool: (schoolId: string) => void;
  readonly onOpenCreateSchool: () => void;
  readonly onRunCloudRepair: () => void;
  readonly onExportCsv: () => void;
  readonly onExportJson: () => void;
}

const FREE_TIER_LIMIT_MB = 500;

/**
 * Production-grade Central Administration analytics, capacity gauge,
 * role distribution, and quick-export widgets.
 */
export function CentralAdminWidgets({
  overview,
  deadLetterCount,
  busy,
  onJumpPendingUsers,
  onBulkApprovePending,
  onInspectSchool,
  onOpenCreateSchool,
  onRunCloudRepair,
  onExportCsv,
  onExportJson,
}: CentralAdminWidgetsProps) {
  const t = overview?.telemetry;
  const schools = useMemo(() => overview?.schools ?? [], [overview?.schools]);
  const users = useMemo(() => overview?.users ?? [], [overview?.users]);

  const dbSizeMb = t?.database_size_mb ?? 0;
  const storagePct = Math.min(
    100,
    Math.max(0, (dbSizeMb / FREE_TIER_LIMIT_MB) * 100),
  );
  const storageBarClass =
    storagePct >= 85
      ? "bg-bd-red-600"
      : storagePct >= 65
        ? "bg-amber-500"
        : "bg-bd-green-700 dark:bg-emerald-500";

  const topSchools = useMemo(() => {
    return [...schools]
      .sort((a, b) => b.student_count - a.student_count)
      .slice(0, 6);
  }, [schools]);

  const maxStudents = useMemo(
    () => Math.max(1, ...topSchools.map((s) => s.student_count)),
    [topSchools],
  );

  const roleStats = useMemo(() => {
    const counts = { admin: 0, head_teacher: 0, teacher: 0, viewer: 0 };
    let centralAdminCount = 0;
    const schoolUsers: CentralAdminUserSummary[] = [];

    for (const u of users) {
      const isCentral =
        u.school_id === "__central__" || isPrimaryAdminEmail(u.email ?? "");
      if (isCentral) {
        centralAdminCount += 1;
        continue;
      }
      schoolUsers.push(u);
      if (u.role === "headteacher" || u.role === "head_teacher") {
        counts.head_teacher += 1;
      } else if (u.role in counts) {
        counts[u.role] += 1;
      }
    }
    const approved = schoolUsers.filter((u) => u.approved).length;
    const pending = schoolUsers.length - approved;
    const approvedPct =
      schoolUsers.length > 0
        ? Math.round((approved / schoolUsers.length) * 100)
        : 100;
    return { counts, centralAdminCount, approved, pending, approvedPct };
  }, [users]);

  const engagementBoard = useMemo(() => {
    return [...schools]
      .map((s) => {
        const score = Math.min(
          100,
          (s.student_count > 0 ? 40 : 0) +
            ((s.user_count ?? 0) > 0 ? 20 : 0) +
            ((s.attendance_count ?? 0) > 0 ? 20 : 0) +
            ((s.fln_count ?? 0) + (s.mtr_count ?? 0) > 0 ? 20 : 0),
        );
        return { ...s, score };
      })
      .sort((a, b) => b.score - a.score || b.student_count - a.student_count)
      .slice(0, 5);
  }, [schools]);

  const readinessChecks = useMemo(() => {
    const realtimeOk = (t?.realtime_tables ?? 0) >= 5;
    const syncClean = deadLetterCount === 0;
    const storageHealthy = storagePct < 80;
    const schoolsReady = (t?.active_schools ?? 0) > 0;
    return [
      { label: "রিয়েল-টাইম সিঙ্ক (৫ টেবিল)", ok: realtimeOk },
      { label: "ডেড-লেটার মুক্ত", ok: syncClean },
      { label: "ডেটাবেস ক্যাপাসিটি নিরাপদ", ok: storageHealthy },
      { label: "সক্রিয় বিদ্যালয় প্রস্তুত", ok: schoolsReady },
    ];
  }, [t?.realtime_tables, t?.active_schools, deadLetterCount, storagePct]);

  const readinessScore = readinessChecks.filter((c) => c.ok).length;

  return (
    <section aria-label="কেন্দ্রীয় বিশ্লেষণ ও সিস্টেম স্বাস্থ্য" className="space-y-4">
      {/* Pending Approval Action Banner */}
      {roleStats.pending > 0 && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-heading font-bold text-amber-950 dark:text-amber-200">
              {toBn(roleStats.pending)} জন ব্যবহারকারী অনুমোদনের অপেক্ষায় আছেন
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
              নতুন শিক্ষক বা বিদ্যালয় অ্যাডমিনদের অ্যাক্সেস যাচাই করে অনুমোদন দিন বা
              অপ্রয়োজনীয় অ্যাকাউন্ট সরিয়ে ফেলুন।
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto">
            <button
              type="button"
              disabled={busy || overview?.source !== "cloud"}
              onClick={onBulkApprovePending}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              সব অনুমোদন ({toBn(roleStats.pending)})
            </button>
            <button
              type="button"
              onClick={onJumpPendingUsers}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-heading font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              তালিকা দেখুন →
            </button>
          </div>
        </div>
      )}

      {/* Quick Operations & Export Bar */}
      <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-heading font-bold text-text-primary">
            দ্রুত অপারেশন ও রিপোর্ট এক্সপোর্ট
          </h2>
          <p className="text-xs text-text-secondary mt-0.5">
            সকল বিদ্যালয় ও ব্যবহারকারীর পূর্ণাঙ্গ রিপোর্ট ডাউনলোড অথবা তাৎক্ষণিক
            রক্ষণাবেক্ষণ চালান।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onOpenCreateSchool}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold transition-colors disabled:opacity-50 cursor-pointer"
          >
            + নতুন বিদ্যালয়
          </button>
          <button
            type="button"
            disabled={busy || !overview}
            onClick={onExportCsv}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800 hover:bg-surface-muted dark:hover:bg-slate-700 text-text-primary text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            CSV রিপোর্ট
          </button>
          <button
            type="button"
            disabled={busy || !overview}
            onClick={onExportJson}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800 hover:bg-surface-muted dark:hover:bg-slate-700 text-text-primary text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            JSON ব্যাকআপ
          </button>
          <button
            type="button"
            disabled={busy || overview?.source !== "cloud"}
            onClick={onRunCloudRepair}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-bd-green-800 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors disabled:opacity-50 cursor-pointer"
          >
            ক্লাউড রিপেয়ার
          </button>
        </div>
      </div>

      {/* 3-Column Enterprise Analytics Widgets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Widget 1: Database Storage Capacity & 2027 Production Readiness */}
        <article className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-heading font-bold text-text-primary">
                ডেটাবেস ক্যাপাসিটি ও প্রস্তুতি
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                Supabase ফ্রি-টিয়ার স্টোরেজ ও {toBn(new Date().getFullYear())}{" "}
                প্রোডাকশন হেলথ
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300 px-2.5 py-0.5 text-micro font-bold tabular-nums">
              {toBn(readinessScore)}/{toBn(readinessChecks.length)} প্রস্তুত
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-text-secondary">ব্যবহৃত স্টোরেজ</span>
              <span className="text-text-primary tabular-nums">
                {dbSizeMb > 0 ? `${toBn(dbSizeMb.toFixed(2))} MB` : "—"} /{" "}
                {toBn(FREE_TIER_LIMIT_MB)} MB
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="ডেটাবেস স্টোরেজ ব্যবহার"
              aria-valuenow={Math.round(storagePct)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${storageBarClass}`}
                style={{
                  width: `${Math.max(storagePct, dbSizeMb > 0 ? 3 : 0)}%`,
                }}
              />
            </div>
            <div className="text-micro text-text-tertiary tabular-nums">
              {dbSizeMb > 0
                ? `মোট ধারণক্ষমতার ${toBn(storagePct.toFixed(1))}% ব্যবহৃত হয়েছে`
                : "ক্লাউড সংযোগ সক্রিয় হলে লাইভ সাইজ দেখাবে"}
            </div>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5 pt-1 border-t border-border-subtle dark:border-slate-800">
            {readinessChecks.map((item) => (
              <li
                key={item.label}
                className="flex items-center justify-between text-xs"
              >
                <span className="text-text-secondary">{item.label}</span>
                <span
                  className={`font-bold ${
                    item.ok
                      ? "text-bd-green-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {item.ok ? "সক্রিয়" : "যাচাই প্রয়োজন"}
                </span>
              </li>
            ))}
          </ul>
        </article>

        {/* Widget 2: School-wise Student Distribution Ranked Bars */}
        <article className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-heading font-bold text-text-primary">
                বিদ্যালয়ভিত্তিক শিক্ষার্থী বণ্টন
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                সর্বাধিক শিক্ষার্থীসহ শীর্ষ বিদ্যালয়সমূহ
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-surface-muted dark:bg-slate-800 text-text-secondary px-2.5 py-0.5 text-micro font-bold tabular-nums">
              মোট {toBn(t?.total_students ?? 0)} জন
            </span>
          </div>

          {topSchools.length === 0 ? (
            <div className="py-8 text-center text-xs text-text-secondary">
              কোনো বিদ্যালয়ের তথ্য পাওয়া যায়নি।
            </div>
          ) : (
            <div className="space-y-2.5">
              {topSchools.map((sc) => {
                const widthPct = Math.round(
                  (sc.student_count / maxStudents) * 100,
                );
                const sharePct =
                  (t?.total_students ?? 0) > 0
                    ? Math.round(
                        (sc.student_count / (t?.total_students ?? 1)) * 100,
                      )
                    : 0;
                return (
                  <div key={sc.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-text-primary truncate min-w-0">
                        {sc.name}
                      </span>
                      <span className="shrink-0 font-bold text-text-secondary tabular-nums">
                        {toBn(sc.student_count)} জন ({toBn(sharePct)}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          sc.is_suspended
                            ? "bg-amber-500"
                            : "bg-bd-green-700 dark:bg-emerald-500"
                        }`}
                        style={{
                          width: `${Math.max(widthPct, sc.student_count > 0 ? 4 : 0)}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        {/* Widget 3: User Access & Role Breakdown */}
        <article className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-heading font-bold text-text-primary">
                অ্যাক্সেস ও ভূমিকা বিশ্লেষণ
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                সকল বিদ্যালয়ের ব্যবহারকারীদের অনুমোদন ও পদবি
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300 px-2.5 py-0.5 text-micro font-bold tabular-nums">
              {toBn(roleStats.approvedPct)}% অনুমোদিত
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-bd-green-800 dark:text-emerald-300">
                অনুমোদিত: {toBn(roleStats.approved)} জন
              </span>
              <span className="text-amber-700 dark:text-amber-300">
                অপেক্ষমাণ: {toBn(roleStats.pending)} জন
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-amber-200 dark:bg-amber-950 overflow-hidden">
              <div
                className="h-full bg-bd-green-700 dark:bg-emerald-500 transition-all duration-500"
                style={{ width: `${roleStats.approvedPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {(
              [
                ["অ্যাডমিন", roleStats.counts.admin],
                ["প্রধান শিক্ষক", roleStats.counts.head_teacher],
                ["সহকারী শিক্ষক", roleStats.counts.teacher],
                ["পর্যবেক্ষক", roleStats.counts.viewer],
              ] as const
            ).map(([label, count]) => (
              <div
                key={label}
                className="rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-950/60 px-3 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-xs text-text-secondary truncate">
                  {label}
                </span>
                <span className="text-sm font-heading font-bold text-text-primary tabular-nums shrink-0">
                  {toBn(count)}
                </span>
              </div>
            ))}
          </div>

          {roleStats.centralAdminCount > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-bd-green-800 dark:text-emerald-300">
                  সেন্ট্রাল অ্যাডমিন
                </span>
                <span className="text-micro text-text-tertiary ml-1.5">
                  (বিদ্যালয় তালিকা থেকে পৃথক)
                </span>
              </div>
              <span className="text-sm font-heading font-bold text-bd-green-800 dark:text-emerald-300 tabular-nums shrink-0">
                {toBn(roleStats.centralAdminCount)}
              </span>
            </div>
          )}
        </article>
      </div>

      {/* Widget 4: School Adoption & Engagement Leaderboard */}
      <article className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-heading font-bold text-text-primary">
              বিদ্যালয় সক্রিয়তা ও এনগেজমেন্ট লিডারবোর্ড
            </h3>
            <p className="text-xs text-text-secondary mt-0.5">
              শিক্ষার্থী, শিক্ষক, হাজিরা ও FLN/MTR ব্যবহারের ভিত্তিতে প্রতিটি
              বিদ্যালয়ের প্রস্তুতি স্কোর
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-surface-muted dark:bg-slate-800 text-text-secondary px-2.5 py-0.5 text-micro font-bold">
            শীর্ষ {toBn(engagementBoard.length)} বিদ্যালয়
          </span>
        </div>

        {engagementBoard.length === 0 ? (
          <p className="text-xs text-text-secondary py-2">
            কোনো বিদ্যালয়ের সক্রিয়তা ডেটা এখনো পাওয়া যায়নি।
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {engagementBoard.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onInspectSchool(sc.id)}
                className="text-left rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-950/60 hover:border-bd-green-600 dark:hover:border-emerald-600 p-3 space-y-2 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-heading font-bold text-text-primary truncate">
                    {sc.name}
                  </span>
                  <span
                    className={`shrink-0 text-micro px-2 py-0.5 rounded-full font-bold tabular-nums ${
                      sc.score >= 80
                        ? "bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300"
                        : sc.score >= 40
                          ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                          : "bg-rose-100 dark:bg-rose-950 text-bd-red-700 dark:text-rose-300"
                    }`}
                  >
                    {toBn(sc.score)}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      sc.score >= 80
                        ? "bg-bd-green-700 dark:bg-emerald-500"
                        : sc.score >= 40
                          ? "bg-amber-500"
                          : "bg-bd-red-600"
                    }`}
                    style={{ width: `${Math.max(sc.score, 6)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-micro text-text-tertiary tabular-nums">
                  <span>শিক্ষার্থী: {toBn(sc.student_count)}</span>
                  <span>হাজিরা: {toBn(sc.attendance_count ?? 0)}</span>
                  <span>
                    FLN/MTR: {toBn((sc.fln_count ?? 0) + (sc.mtr_count ?? 0))}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}
