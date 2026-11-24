import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { db } from "../db/schema";
import {
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  getActiveSubjects,
} from "../lib/calculations";
import { useAuth } from "../contexts/AuthContext";
import type { Student, ClassConfig, GradingScaleRow } from "../types";
import { Link } from "react-router-dom";
import { EmptyIllustration } from "../components/EmptyState";
import {
  CheckCircleIcon,
  AlertCircleIcon,
  TrophyIcon,
} from "../components/Icons";

const EXCELLENT_PASS_RATE = 80;
const COLORS = ["#047857", "#10b981", "#f59e0b", "#ef4444", "#6b7280"];

function derive(
  student: Student,
  classConfig: ClassConfig,
  gradingScale: GradingScaleRow[],
) {
  const avg = calculateAverage(student, classConfig);
  const { gpa, grade } = lookupGpaAndGrade(avg, gradingScale);
  const result = calculateResult(student, classConfig, gradingScale);
  return { avg, gpa, grade, result };
}

export default function Dashboard() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id;
  const [activeTab, setActiveTab] = useState<"matrix" | "analytics">("matrix");

  const classes = useLiveQuery(() =>
    schoolId
      ? db.classes.where("schoolId").equals(schoolId).toArray()
      : db.classes.toArray(),
  );
  const students = useLiveQuery(() =>
    schoolId
      ? db.students.where("schoolId").equals(schoolId).toArray()
      : db.students.toArray(),
  );
  const scale = useLiveQuery(() =>
    schoolId
      ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
      : db.gradingScale.toArray(),
  );
  const school = useLiveQuery(() => db.school.get("school"));

  const ready =
    !!classes &&
    !!students &&
    !!scale &&
    classes.length > 0 &&
    scale.length > 0;
  const classMap = useMemo(
    () => new Map((classes ?? []).map((c) => [c.id, c])),
    [classes],
  );

  const derivedAll = useMemo(() => {
    if (!ready) return [];
    return (students ?? [])
      .map((s) =>
        classMap.get(s.classId)
          ? derive(s, classMap.get(s.classId)!, scale)
          : null,
      )
      .filter((d): d is NonNullable<typeof d> => d !== null);
  }, [ready, students, classMap, scale]);

  const classSummaries = useMemo(() => {
    if (!ready) return [];
    return [...classes]
      .sort((a, b) => a.id - b.id)
      .map((cc) => {
        const list = students!.filter((s) => s.classId === cc.id);
        const d = list.map((s) => derive(s, cc, scale!));
        const count = list.length;
        const subjectCount = getActiveSubjects(cc).length;
        const a = d.map((x) => x.avg).filter((x) => !Number.isNaN(x));
        const avg = a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
        const topAvg = a.length ? Math.max(...a) : 0;
        const aPlusCount = d.filter((x) => x.grade === "A+").length;
        const needsCareCount = d.filter(
          (x) => x.result === "Fail" || x.avg < 33,
        ).length;
        const p = d.filter((x) => x.result === "Pass").length;
        const f = d.filter((x) => x.result === "Fail").length;
        const inc = d.filter((x) => x.result === "Incomplete").length;
        const ev = p + f;
        const passRate = ev ? (p / ev) * 100 : 0;
        const status =
          count === 0
            ? "—"
            : passRate >= EXCELLENT_PASS_RATE
              ? "Excellent"
              : passRate >= 50
                ? "Good"
                : "Review";
        return {
          id: cc.id,
          name: cc.name,
          count,
          subjectCount,
          avg,
          topAvg,
          aPlusCount,
          needsCareCount,
          passedCount: p,
          failedCount: f,
          incompleteCount: inc,
          passRate,
          status,
        };
      });
  }, [ready, classes, students, scale]);

  const topAchievers = useMemo(() => {
    if (!ready) return [];
    const evaluatedList = (students ?? [])
      .map((s) => {
        const cc = classMap.get(s.classId);
        if (!cc) return null;
        const d = derive(s, cc, scale);
        return {
          student: s,
          className: cc.name,
          ...d,
        };
      })
      .filter(
        (x): x is NonNullable<typeof x> =>
          x !== null && !Number.isNaN(x.avg) && x.avg > 0,
      );

    return evaluatedList.sort((a, b) => b.avg - a.avg).slice(0, 5);
  }, [ready, students, classMap, scale]);

  const subjectStats = useMemo(() => {
    if (!ready || !classes || !students) return [];
    const subjectMap = new Map<
      string,
      {
        totalFull: number;
        totalObtained: number;
        count: number;
        passCount: number;
      }
    >();

    for (const s of students) {
      const cc = classMap.get(s.classId);
      if (!cc) continue;
      for (const subj of getActiveSubjects(cc)) {
        const mark = s.marks?.[subj.name];
        if (mark == null) continue;
        const cur = subjectMap.get(subj.name) || {
          totalFull: 0,
          totalObtained: 0,
          count: 0,
          passCount: 0,
        };
        cur.totalFull += subj.fullMarks;
        cur.totalObtained += mark;
        cur.count += 1;
        if (subj.fullMarks > 0 && (mark / subj.fullMarks) * 100 >= 33) {
          cur.passCount += 1;
        }
        subjectMap.set(subj.name, cur);
      }
    }

    return Array.from(subjectMap.entries())
      .map(([name, data]) => {
        const avgPct =
          data.totalFull > 0 ? (data.totalObtained / data.totalFull) * 100 : 0;
        const passRate =
          data.count > 0 ? (data.passCount / data.count) * 100 : 0;
        return {
          name,
          count: data.count,
          avgPct,
          passRate,
        };
      })
      .sort((a, b) => b.avgPct - a.avgPct);
  }, [ready, classes, students, classMap]);

  const chartData = useMemo(() => {
    if (!ready) return [];
    return classSummaries.map((c) => ({
      name: c.name,
      গড়: Math.round(c.avg * 10) / 10,
      পাস: Math.round(c.passRate * 10) / 10,
    }));
  }, [ready, classSummaries]);

  const gradeDist = useMemo(() => {
    const counts: Record<string, number> = {};
    derivedAll.forEach((d) => {
      counts[d.grade] = (counts[d.grade] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [derivedAll]);

  const totalStudents = students?.length ?? 0;
  const passed = derivedAll.filter((d) => d.result === "Pass").length;
  const failed = derivedAll.filter((d) => d.result === "Fail").length;
  const evaluated = passed + failed;
  const overallPass = evaluated ? (passed / evaluated) * 100 : 0;
  const avgs = derivedAll.map((d) => d.avg).filter((a) => !Number.isNaN(a));
  const overallAvg = avgs.length
    ? avgs.reduce((a, b) => a + b, 0) / avgs.length
    : 0;
  const aPlus = derivedAll.filter((d) => d.grade === "A+").length;
  const incomplete = derivedAll.filter((d) => d.result === "Incomplete").length;

  const isEmpty = totalStudents === 0;

  if (!ready) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 bg-gray-100 rounded-xl w-48" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-gray-100 rounded-2xl" />
          ))}
        </div>
        <div className="h-64 bg-gray-100 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6 md:space-y-8">
      {/* Header — institutional bento style */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-bd-green-50 border border-bd-green-200 text-bd-green-800 text-xs font-semibold mb-2">
            <span>◆</span>
            <span>ULTIMATE SCHOOL RESULT COMMAND CENTER</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-gray-900">
            {school?.name || "বেজখন্ড সঃ প্রাঃ বিদ্যালয়"}
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1 flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-medium text-bd-green-700">
              <span className="w-2 h-2 bg-bd-green-600 rounded-full animate-pulse" />
              প্রথম প্রান্তিক মূল্যায়ন
            </span>
            <span className="w-1 h-1 bg-gray-300 rounded-full" />
            <span>
              শিক্ষাবর্ষ: <b>২০২৬</b>
            </span>
            <span className="w-1 h-1 bg-gray-300 rounded-full" />
            <span>১০০% অফলাইন IndexedDB</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-gray-100 dark:bg-slate-800 p-1 border border-gray-200 dark:border-slate-700 text-xs font-semibold">
            <button
              onClick={() => setActiveTab("matrix")}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                activeTab === "matrix"
                  ? "bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-sm"
                  : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
              }`}
            >
              কমান্ড ম্যাট্রিক্স
            </button>
            <button
              onClick={() => setActiveTab("analytics")}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                activeTab === "analytics"
                  ? "bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-sm"
                  : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
              }`}
            >
              গ্রাফ ও অ্যানালিটিক্স
            </button>
          </div>
          <Link
            to="/app/roster"
            className="hidden md:inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-bd-green-800 text-white text-xs font-semibold hover:bg-bd-green-900 transition-colors shadow-sm"
          >
            + নতুন শিক্ষার্থী
          </Link>
        </div>
      </div>

      {/* KPI HUD Widgets */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-bd-green-900 via-bd-green-800 to-bd-green-900 p-4 sm:p-5 text-white shadow-soft">
          <p className="text-xs font-semibold text-bd-green-200 uppercase tracking-wider">
            মোট শিক্ষার্থী
          </p>
          <p className="text-2xl sm:text-3xl font-heading font-bold mt-2">
            {totalStudents}
          </p>
          <p className="text-xs text-emerald-200 mt-1 font-medium">
            {classes?.length} টি সক্রিয় শ্রেণি • ১-৫
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 sm:p-5 shadow-soft">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            পাসের হার
          </p>
          <p className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100 mt-2">
            {evaluated ? overallPass.toFixed(1) + "%" : "—"}
          </p>
          <div className="mt-2.5 h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-bd-green-600 rounded-full transition-all duration-500"
              style={{ width: `${overallPass}%` }}
            />
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-1.5">
            {passed} জন পাস • {failed} ফেল
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 sm:p-5 shadow-soft">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            গড় শতকরা
          </p>
          <p className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100 mt-2">
            {totalStudents ? overallAvg.toFixed(1) + "%" : "—"}
          </p>
          <div className="mt-2.5 h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gold rounded-full transition-all duration-500"
              style={{ width: `${overallAvg}%` }}
            />
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-1.5">
            A+ {aPlus} জন • অসম্পূর্ণ {incomplete}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 sm:p-5 shadow-soft">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            দ্রুত অ্যাকশন
          </p>
          <div className="mt-2.5 space-y-1.5">
            <Link
              to="/app/report-card"
              className="flex items-center justify-between text-xs font-semibold text-bd-green-800 dark:text-bd-green-300 hover:text-bd-green-900 dark:hover:text-bd-green-200 p-1.5 rounded-lg bg-bd-green-50/50 dark:bg-bd-green-950/40 hover:bg-bd-green-50 dark:hover:bg-bd-green-900/50 transition-colors"
            >
              <span>ফলাফল কার্ড প্রিন্ট</span>
              <span>→</span>
            </Link>
            <Link
              to="/app/import"
              className="flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-slate-300 hover:text-gray-900 dark:hover:text-slate-100 p-1.5 rounded-lg bg-gray-50 dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-750 transition-colors"
            >
              <span>এক্সেল ইমপোর্ট/ব্যাকআপ</span>
              <span>⤓</span>
            </Link>
          </div>
        </div>
      </div>

      {isEmpty ? (
        <div className="rounded-2xl border-2 border-dashed border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
          <EmptyIllustration className="w-40 h-32 mx-auto" />
          <h3 className="font-heading font-semibold text-gray-900 dark:text-slate-100 mt-4">
            এখনও কোনো শিক্ষার্থী নেই
          </h3>
          <p className="text-sm text-slate-700 dark:text-slate-300 mt-2 max-w-md mx-auto leading-relaxed">
            শ্রেণি তালিকা থেকে নতুন শিক্ষার্থী যোগ করুন অথবা Excel ফাইল আপলোড করুন।
          </p>
          <Link
            to="/app/roster"
            className="inline-flex mt-6 px-6 py-2.5 rounded-xl bg-bd-green-800 text-white text-sm font-semibold hover:bg-bd-green-900 transition-all shadow-sm"
          >
            প্রথম শিক্ষার্থী যোগ করুন →
          </Link>
        </div>
      ) : (
        <>
          {/* Master Class Performance Matrix (from v9 A4 Command Center) */}
          {activeTab === "matrix" && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 overflow-hidden shadow-soft">
              <div className="px-5 py-4 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-base">
                    শ্রেণিভিত্তিক ফলাফল কমান্ড ম্যাট্রিক্স
                  </h2>
                  <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                    সর্বশেষ এক্সেল v9 A4 স্প্রেডশিট স্ট্রাকচার অনুযায়ী বাস্তবায়ন
                  </p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-bd-green-50 dark:bg-bd-green-950/40 text-bd-green-800 dark:text-bd-green-300 border border-bd-green-200 dark:border-bd-green-800/40 font-semibold">
                  {classSummaries.length} টি সক্রিয় শ্রেণি
                </span>
              </div>
              <div
                tabIndex={0}
                role="region"
                aria-label="শ্রেণিভিত্তিক ফলাফল কমান্ড ম্যাট্রিক্স টেবিল"
                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-emerald-700"
              >
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <caption className="sr-only">
                    শ্রেণিভিত্তিক ফলাফল এবং পারফরম্যান্স সারাংশ
                  </caption>
                  <thead>
                    <tr className="bg-gray-50/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-b border-gray-200 dark:border-slate-700 text-xs">
                      <th className="px-4 py-3 font-semibold">শ্রেণি</th>
                      <th className="px-3 py-3 font-semibold text-center">
                        শিক্ষার্থী
                      </th>
                      <th className="px-3 py-3 font-semibold text-center">
                        বিষয়
                      </th>
                      <th className="px-3 py-3 font-semibold text-center">
                        শ্রেণির গড় %
                      </th>
                      <th className="px-3 py-3 font-semibold text-center">
                        শীর্ষ গড় %
                      </th>
                      <th className="px-3 py-3 font-semibold text-center">
                        A+ প্রাপ্ত
                      </th>
                      <th className="px-3 py-3 font-semibold text-center">
                        উন্নতি প্রয়োজন
                      </th>
                      <th className="px-4 py-3 font-semibold text-center">
                        পাসের হার %
                      </th>
                      <th className="px-3 py-3 font-semibold text-center">
                        অগ্রগতি
                      </th>
                      <th className="px-3 py-3 font-semibold text-center">
                        অবস্থা
                      </th>
                      <th className="px-4 py-3 font-semibold text-right">
                        অ্যাকশন
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {classSummaries.map((c) => (
                      <tr
                        key={c.id}
                        className="hover:bg-bd-green-50/20 transition-colors"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span className="w-6 h-6 rounded-lg bg-bd-green-800 text-white flex items-center justify-center text-xs font-bold">
                              {c.id}
                            </span>
                            <span className="font-semibold text-gray-900">
                              {c.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center font-medium text-gray-800">
                          {c.count} জন
                        </td>
                        <td className="px-3 py-3.5 text-center text-slate-700">
                          {c.subjectCount} টি
                        </td>
                        <td className="px-3 py-3.5 text-center font-semibold text-gray-900">
                          {c.count ? `${c.avg.toFixed(1)}%` : "—"}
                        </td>
                        <td className="px-3 py-3.5 text-center font-bold text-bd-green-800">
                          {c.topAvg ? `${c.topAvg.toFixed(1)}%` : "—"}
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-gold/15 text-yellow-950 font-bold text-xs">
                            {c.aPlusCount}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${c.needsCareCount > 0 ? "bg-red-50 text-red-800" : "bg-gray-100 text-slate-700"}`}
                          >
                            {c.needsCareCount}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <div className="inline-flex items-center gap-2">
                            <span className="font-bold text-gray-900">
                              {c.count ? `${c.passRate.toFixed(0)}%` : "—"}
                            </span>
                            <div className="w-12 h-1.5 bg-gray-100 rounded-full overflow-hidden hidden sm:block">
                              <div
                                className="h-full bg-bd-green-600 rounded-full"
                                style={{ width: `${c.passRate}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center text-xs text-slate-700">
                          {c.passedCount + c.failedCount}/{c.count}
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold border ${
                              c.status === "Excellent"
                                ? "bg-emerald-50 text-emerald-900 border-emerald-300"
                                : c.status === "Good"
                                  ? "bg-blue-50 text-blue-900 border-blue-300"
                                  : c.status === "Review"
                                    ? "bg-amber-50 text-amber-900 border-amber-300"
                                    : "bg-gray-100 text-slate-700 border-gray-200"
                            }`}
                          >
                            {c.status === "Excellent" ? (
                              <span className="inline-flex items-center gap-1">
                                <CheckCircleIcon
                                  size={12}
                                  className="text-emerald-700"
                                />
                                <span>Excellent</span>
                              </span>
                            ) : c.status === "Good" ? (
                              <span className="inline-flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-700" />
                                <span>Good</span>
                              </span>
                            ) : c.status === "Review" ? (
                              <span className="inline-flex items-center gap-1">
                                <AlertCircleIcon
                                  size={12}
                                  className="text-amber-700"
                                />
                                <span>Review</span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={`/app/roster?classId=${c.id}`}
                              className="px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium transition-colors"
                            >
                              রস্টার
                            </Link>
                            <Link
                              to={`/app/report-card?classId=${c.id}`}
                              className="px-2 py-1 rounded bg-bd-green-50 hover:bg-bd-green-100 text-bd-green-800 text-xs font-semibold transition-colors"
                            >
                              কার্ড
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Analytics & Charts View */}
          {activeTab === "analytics" && (
            <div className="grid lg:grid-cols-3 gap-4">
              <section className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 sm:p-6 shadow-soft">
                <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 mb-1">
                  গড় বনাম পাস — ক্লাসভিত্তিক তুলনা
                </h2>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-4">
                  শ্রেণির সামগ্রিক গড় স্কোর ও পাসের হারের তুলনা
                </p>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: "#475569", fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fill: "#475569", fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "12px",
                          border: "1px solid #e5e7eb",
                          boxShadow: "0 8px 24px rgba(0,0,0,0.06)",
                        }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: 12, paddingTop: "12px" }}
                      />
                      <Bar dataKey="গড়" fill="#047857" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="পাস" fill="#111827" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 sm:p-6 shadow-soft">
                <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 mb-1">
                  গ্রেড বণ্টন অনুপাত
                </h2>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-4">
                  বিদ্যালয়ের সকল শিক্ষার্থীর ফলাফল গ্রেড বণ্টন
                </p>
                <div className="h-56">
                  {gradeDist.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={gradeDist}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={75}
                          paddingAngle={3}
                        >
                          {gradeDist.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend verticalAlign="bottom" height={36} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-slate-600 dark:text-slate-400 font-medium">
                      ডেটা নেই
                    </div>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-2.5 border border-emerald-200 dark:border-emerald-800/40">
                    <div className="text-base font-bold text-emerald-900 dark:text-emerald-200">
                      {passed}
                    </div>
                    <div className="text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                      পাস
                    </div>
                  </div>
                  <div className="rounded-xl bg-red-50 dark:bg-rose-950/40 p-2.5 border border-red-200 dark:border-rose-800/40">
                    <div className="text-base font-bold text-red-900 dark:text-rose-200">
                      {failed}
                    </div>
                    <div className="text-xs text-red-800 dark:text-rose-300 font-semibold">
                      ফেল
                    </div>
                  </div>
                  <div className="rounded-xl bg-gray-50 dark:bg-slate-800 p-2.5 border border-gray-300 dark:border-slate-700">
                    <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {incomplete}
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
                      অসম্পূর্ণ
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* Cutting Edge Widgets Grid: Top Performers & Subject Competency */}
          <div className="grid md:grid-cols-2 gap-4">
            {/* Top High Achievers Leaderboard */}
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 shadow-soft">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-slate-800 mb-3">
                <div className="flex items-center gap-2">
                  <TrophyIcon size={16} className="text-amber-600" />
                  <h3 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm">
                    শীর্ষ মেধাবী শিক্ষার্থী (Top Performers)
                  </h3>
                </div>
                <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                  সর্বোচ্চ গড় স্কোর
                </span>
              </div>
              <div className="space-y-2.5">
                {topAchievers.map((item, index) => (
                  <div
                    key={item.student.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/70 dark:bg-slate-800/60 hover:bg-bd-green-50/30 dark:hover:bg-bd-green-950/30 transition-colors border border-gray-100 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          index === 0
                            ? "bg-gold text-gray-900 shadow-sm"
                            : index === 1
                              ? "bg-gray-300 text-gray-900"
                              : index === 2
                                ? "bg-amber-700 text-white"
                                : "bg-gray-200 text-gray-900"
                        }`}
                      >
                        {index + 1}
                      </span>
                      <div>
                        <div className="font-semibold text-gray-900 dark:text-slate-100 text-xs sm:text-sm">
                          {item.student.name}
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                          শ্রেণি: {item.className} • রোল: {item.student.roll}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-bd-green-900 dark:text-emerald-300 text-xs sm:text-sm">
                        {item.avg.toFixed(2)}%
                      </div>
                      <span className="inline-block px-2 py-0.5 rounded-full bg-bd-green-100 dark:bg-emerald-950/60 text-bd-green-900 dark:text-emerald-300 font-bold text-xs">
                        {item.grade}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Subject Competency & Skill Gap Breakdown */}
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 shadow-soft">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-slate-800 mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-bd-green-700 dark:text-emerald-400 text-base">■</span>
                  <h3 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm">
                    বিষয়ভিত্তিক পারফরম্যান্স ও দক্ষতা
                  </h3>
                </div>
                <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                  গড় ও পাসের হার
                </span>
              </div>
              <div className="space-y-3">
                {subjectStats.map((subj) => (
                  <div key={subj.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-gray-800">
                      <span>{subj.name}</span>
                      <span className="text-slate-700 font-medium">
                        গড়:{" "}
                        <b className="text-bd-green-800">
                          {subj.avgPct.toFixed(1)}%
                        </b>{" "}
                        • পাস:{" "}
                        <b className="text-gray-900">
                          {subj.passRate.toFixed(0)}%
                        </b>
                      </span>
                    </div>
                    <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          subj.passRate >= 80
                            ? "bg-bd-green-600"
                            : subj.passRate >= 60
                              ? "bg-emerald-500"
                              : subj.passRate >= 40
                                ? "bg-amber-500"
                                : "bg-red-500"
                        }`}
                        style={{ width: `${subj.passRate}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
