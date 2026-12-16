import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useMemo, useState } from "react";
import type {
  AttendanceRecord,
  ClassConfig,
  School,
  Student,
} from "../../types";
import { toBn } from "../../lib/numerals";
import { AwardIcon, CloseIcon, PrinterIcon, TrophyIcon } from "../atoms";

export interface AttendanceHonourCertModalProps {
  readonly isOpen: boolean;
  readonly school: School | undefined;
  readonly classes: ClassConfig[];
  readonly students: Student[];
  readonly attendanceRecords: AttendanceRecord[];
  readonly defaultMonth: string; // YYYY-MM
  readonly onClose: () => void;
}

interface QualifyingStudent {
  student: Student;
  className: string;
  presentDays: number;
  totalDays: number;
  pct: number;
}

const BN_MONTHS = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
];

function formatMonthBn(yearMonth: string): string {
  const parts = yearMonth.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return toBn(yearMonth);
  }
  return `${BN_MONTHS[m - 1]} ${toBn(y)}`;
}

export function AttendanceHonourCertModal({
  isOpen,
  school,
  classes,
  students,
  attendanceRecords,
  defaultMonth,
  onClose,
}: AttendanceHonourCertModalProps) {
  useEscapeKey(onClose, isOpen);
  const [periodMode, setPeriodMode] = useState<"month" | "all">("month");
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [selectedClassId, setSelectedClassId] = useState<number | "all">("all");
  const [minPct, setMinPct] = useState<100 | 95 | 90>(100);

  const qualifying = useMemo<QualifyingStudent[]>(() => {
    const classMap = new Map(classes.map((c) => [c.id, c.name]));
    const stats = new Map<string, { present: number; total: number }>();

    for (const rec of attendanceRecords) {
      if (periodMode === "month" && !rec.date.startsWith(selectedMonth)) {
        continue;
      }
      const bucket = stats.get(rec.studentId) ?? { present: 0, total: 0 };
      bucket.total += 1;
      if (rec.status === "present") {
        bucket.present += 1;
      }
      stats.set(rec.studentId, bucket);
    }

    const list: QualifyingStudent[] = [];
    for (const st of students) {
      if (selectedClassId !== "all" && st.classId !== selectedClassId) {
        continue;
      }
      const b = stats.get(st.id);
      if (!b || b.total === 0) continue;
      const pct = Math.round((b.present / b.total) * 100);
      if (pct < minPct) continue;

      list.push({
        student: st,
        className: classMap.get(st.classId) ?? `শ্রেণি ${toBn(st.classId)}`,
        presentDays: b.present,
        totalDays: b.total,
        pct,
      });
    }

    return list.sort((a, b) => {
      if (b.pct !== a.pct) return b.pct - a.pct;
      if (a.student.classId !== b.student.classId) {
        return a.student.classId - b.student.classId;
      }
      return a.student.roll - b.student.roll;
    });
  }, [
    classes,
    students,
    attendanceRecords,
    periodMode,
    selectedMonth,
    selectedClassId,
    minPct,
  ]);

  if (!isOpen) return null;

  const schoolName = school?.name || "সরকারি প্রাথমিক বিদ্যালয়";
  const schoolLocation = [school?.upazila, school?.district]
    .filter(Boolean)
    .join(", ");
  const academicYear = school?.academicYear || String(new Date().getFullYear());
  const logoSrc = school?.logoUrl || "/dpe-logo.svg";
  const periodLabel =
    periodMode === "month"
      ? formatMonthBn(selectedMonth)
      : `শিক্ষাবর্ষ ${toBn(academicYear)}`;
  const issuedDateBn = new Date().toLocaleDateString("bn-BD", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Pair 2 certificates per A4 page for zero paper waste
  const pages: QualifyingStudent[][] = [];
  for (let i = 0; i < qualifying.length; i += 2) {
    pages.push(qualifying.slice(i, i + 2));
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto print:static print:bg-white print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-label="উপস্থিতি সম্মাননা সনদ"
    >
      <div className="min-h-full p-3 sm:p-5 print:p-0 flex flex-col items-center">
        {/* Sticky Screen Toolbar */}
        <div className="no-print static md:sticky md:top-2 z-20 w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-3 sm:p-4 mb-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                <TrophyIcon size={18} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  উপস্থিতি সম্মাননা সনদ (২টি/A4)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  যোগ্য শিক্ষার্থী:{" "}
                  <strong className="text-bd-green-800 dark:text-emerald-400">
                    {toBn(qualifying.length)} জন
                  </strong>{" "}
                  • {toBn(pages.length)} পৃষ্ঠা A4
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={qualifying.length === 0}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-bd-green-800 text-white text-xs font-semibold hover:bg-bd-green-900 disabled:opacity-50 transition-colors shadow-xs"
              >
                <PrinterIcon size={14} />
                <span>প্রিন্ট / PDF (A4)</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="বন্ধ করুন"
                className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <CloseIcon size={18} />
              </button>
            </div>
          </div>

          {/* Filter Row */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPeriodMode("month")}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                  periodMode === "month"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                মাসভিত্তিক
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode("all")}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                  periodMode === "all"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                সমগ্র শিক্ষাবর্ষ
              </button>
            </div>

            {periodMode === "month" && (
              <input
                type="month"
                aria-label="মাস নির্বাচন"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
              />
            )}

            <select
              aria-label="শ্রেণি নির্বাচন"
              value={
                selectedClassId === "all" ? "all" : String(selectedClassId)
              }
              onChange={(e) =>
                setSelectedClassId(
                  e.target.value === "all" ? "all" : Number(e.target.value),
                )
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="all">সকল শ্রেণি</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold ml-auto">
              {([100, 95, 90] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setMinPct(pct)}
                  className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                    minPct === pct
                      ? "bg-bd-green-800 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {pct === 100 ? "১০০%" : `${toBn(pct)}%+`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Empty State */}
        {qualifying.length === 0 ? (
          <div className="no-print w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
            <AwardIcon size={32} className="mx-auto text-amber-600" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              নির্বাচিত সময়কালে {toBn(minPct)}%+ উপস্থিতির কোনো শিক্ষার্থী পাওয়া
              যায়নি।
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ন্যূনতম উপস্থিতির হার (৯৫%+ বা ৯০%+) অথবা সময়কাল পরিবর্তন করে দেখুন।
            </p>
          </div>
        ) : (
          <div className="w-full space-y-5 print:space-y-0">
            {pages.map((pair, pageIdx) => (
              <div
                key={pageIdx}
                className={`doc-cert-sheet honour-cert-pair-page w-full overflow-hidden bg-white text-slate-900 mx-auto max-w-4xl print:max-w-none p-3 sm:p-4 print:p-2 rounded-xl print:rounded-none shadow-md print:shadow-none grid grid-cols-1 print:grid-rows-2 gap-4 print:gap-2 ${
                  pageIdx > 0 ? "print:break-before-page" : ""
                }`}
              >
                {pair.map((item) => {
                  const isPerfect = item.pct === 100;
                  return (
                    <div
                      key={item.student.id}
                      className="relative bg-white border-4 border-double border-bd-green-800 rounded-xl print:rounded-none p-1.5 print:p-1 flex flex-col print:break-inside-avoid"
                    >
                      <div className="flex-1 border-2 border-amber-500/80 rounded-lg print:rounded-none p-4 sm:p-5 print:p-3 flex flex-col justify-between">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-2.5 sm:gap-3 print:gap-2 border-b border-amber-400/70 pb-2.5 print:pb-1.5">
                          <div className="flex items-center gap-2.5 min-w-0 w-full sm:w-auto">
                            <img
                              src={logoSrc}
                              alt="বিদ্যালয় লোগো"
                              className="w-11 h-11 print:w-9 print:h-9 object-contain shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-amber-950 leading-snug break-words">
                                গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা
                                অধিদপ্তর
                              </p>
                              <h3 className="text-base sm:text-lg font-heading font-extrabold text-bd-green-950 leading-snug break-words">
                                {schoolName}
                              </h3>
                              {schoolLocation && (
                                <p className="text-xs text-slate-600 break-words">
                                  {schoolLocation}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="w-full sm:w-auto text-left sm:text-right print:text-right shrink-0">
                            <span className="inline-block px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-600/50 text-amber-950 text-xs font-extrabold tabular-nums">
                              উপস্থিতি: {toBn(item.pct)}%
                            </span>
                            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                              {toBn(item.presentDays)}/{toBn(item.totalDays)}{" "}
                              কর্মদিবস
                            </p>
                          </div>
                        </div>

                        {/* Title Ribbon */}
                        <div className="text-center my-2 print:my-1">
                          <div className="inline-flex items-center gap-1.5 px-4 py-1.5 print:py-1 rounded-xl bg-emerald-50 border-2 border-bd-green-800 text-bd-green-950 font-heading font-extrabold text-sm sm:text-base print:text-xs">
                            <AwardIcon
                              size={16}
                              className="shrink-0 text-amber-700"
                            />
                            <span>
                              {isPerfect
                                ? "শতভাগ উপস্থিতি সম্মাননা সনদ"
                                : "নিয়মিত উপস্থিতি সম্মাননা সনদ"}
                            </span>
                          </div>
                        </div>

                        {/* Citation Body */}
                        <p className="text-xs sm:text-sm print:text-xs text-slate-800 leading-relaxed print:leading-snug text-center px-2">
                          এই মর্মে আনন্দের সাথে জানানো যাচ্ছে যে,{" "}
                          <strong className="text-bd-green-950 font-extrabold">
                            {item.student.name}
                          </strong>
                          {item.student.guardian
                            ? ` (অভিভাবক: ${item.student.guardian})`
                            : ""}
                          , <strong>{item.className}</strong>, রোল:{" "}
                          <strong className="tabular-nums">
                            {toBn(item.student.roll)}
                          </strong>
                          , <strong>{periodLabel}</strong>-এ{" "}
                          <strong className="text-bd-green-950">
                            {toBn(item.pct)}% নিয়মিত উপস্থিতি
                          </strong>{" "}
                          অর্জন করে বিদ্যালয়ের শৃঙ্খলা ও পাঠদানে অনুকরণীয় দৃষ্টান্ত
                          স্থাপন করেছে। আমরা তার উজ্জ্বল ভবিষ্যৎ কামনা করি।
                        </p>

                        {/* Signatures (using div, never footer) */}
                        <div className="shrink-0 pt-4 mt-2 print:pt-1.5 print:mt-1 flex flex-col sm:flex-row print:flex-row items-center sm:items-end print:items-end justify-between gap-4 print:gap-2 text-xs text-slate-700">
                          <div className="text-center w-36">
                            <div className="h-7" />
                            <div className="border-t border-slate-500 pt-1 font-semibold text-slate-800">
                              শ্রেণি শিক্ষক
                            </div>
                          </div>
                          <div className="text-center text-xs text-slate-500 pb-1">
                            তারিখ: {issuedDateBn}
                          </div>
                          <div className="text-center w-40">
                            {school?.headTeacherSignatureUrl ? (
                              <img
                                src={school.headTeacherSignatureUrl}
                                alt="প্রধান শিক্ষকের স্বাক্ষর"
                                className="h-7 mx-auto object-contain mb-0.5"
                              />
                            ) : (
                              <div className="h-7" />
                            )}
                            <div className="border-t border-slate-500 pt-1 font-semibold text-slate-800">
                              প্রধান শিক্ষক
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
