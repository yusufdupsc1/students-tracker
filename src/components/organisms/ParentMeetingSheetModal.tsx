import { useEffect, useMemo, useState } from "react";
import {
  calculateAverage,
  calculateResult,
  lookupGpaAndGrade,
} from "../../lib/calculations";
import {
  findWeakestSubject,
  getTermLabel,
} from "../../lib/dashboardTermAnalytics";
import { toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import type {
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
  TermKey,
} from "../../types";
import { AppLogoMark, CloseIcon, PrinterIcon } from "../atoms";

export interface ParentMeetingSheetModalProps {
  readonly isOpen: boolean;
  readonly school: School | undefined;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly scale: readonly GradingScaleRow[];
  readonly activeTerm: TermKey | "annual";
  readonly onClose: () => void;
}

type AudienceFilter = "all" | "atRisk";

export function ParentMeetingSheetModal({
  isOpen,
  school,
  classConfig,
  students,
  scale,
  activeTerm,
  onClose,
}: ParentMeetingSheetModalProps) {
  const [audience, setAudience] = useState<AudienceFilter>("all");
  const [meetingDate, setMeetingDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [agenda, setAgenda] = useState<string>(
    "প্রান্তিক মূল্যায়ন পর্যালোচনা ও শিক্ষার্থীর শিখন অগ্রগতি আলোচনা",
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const evalTerm: TermKey = activeTerm === "annual" ? "term1" : activeTerm;
  const mutableScale = useMemo(() => [...scale], [scale]);

  const rows = useMemo(() => {
    const computed = students.map((student) => {
      const avg = calculateAverage(student, classConfig, evalTerm);
      const result = calculateResult(
        student,
        classConfig,
        mutableScale,
        evalTerm,
      );
      const grade =
        result === "Incomplete"
          ? "—"
          : lookupGpaAndGrade(avg, mutableScale).grade;
      const weakest = findWeakestSubject(student, classConfig, evalTerm);
      const isAtRisk =
        result === "Fail" ||
        (result !== "Incomplete" && avg < 50) ||
        (student.attendance != null && student.attendance < 80);
      return {
        student,
        avg,
        result,
        grade,
        weakest,
        isAtRisk,
      };
    });

    const filtered =
      audience === "atRisk" ? computed.filter((r) => r.isAtRisk) : computed;

    return filtered.sort((a, b) => a.student.roll - b.student.roll);
  }, [audience, classConfig, evalTerm, mutableScale, students]);

  if (!isOpen) return null;

  const safeLogoUrl = validateLogoDataUrl(school?.logoUrl);
  const formattedDateBn = meetingDate
    ? meetingDate
        .split("-")
        .reverse()
        .map((part) => toBn(part))
        .join("/")
    : "—";

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/65 backdrop-blur-xs overflow-y-auto p-2 sm:p-4 lg:p-6 print:static print:inset-auto print:block print:bg-white print:p-0 print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-labelledby="parent-meeting-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl mx-auto rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-2xl overflow-hidden print:max-w-none print:rounded-none print:border-0 print:shadow-none print:bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar (Screen Only) */}
        <div className="no-print flex flex-col gap-3 px-4 py-3.5 sm:px-5 border-b border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-950/60">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="parent-meeting-sheet-title"
                className="text-base sm:text-lg font-heading font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                অভিভাবক সমাবেশ ও যোগাযোগ রেজিস্টার (A4)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {classConfig.name} শ্রেণি • {getTermLabel(evalTerm)} •{" "}
                {toBn(rows.length)} জন শিক্ষার্থী
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={rows.length === 0}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs sm:text-sm font-heading font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <PrinterIcon size={15} />
                <span>প্রিন্ট করুন</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="বন্ধ করুন"
                className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <CloseIcon size={18} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="md:col-span-4 inline-flex p-1 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setAudience("all")}
                className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  audience === "all"
                    ? "bg-bd-green-800 text-white"
                    : "text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
                }`}
              >
                সকল শিক্ষার্থী ({toBn(students.length)})
              </button>
              <button
                type="button"
                onClick={() => setAudience("atRisk")}
                className={`flex-1 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  audience === "atRisk"
                    ? "bg-rose-700 text-white"
                    : "text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
                }`}
              >
                শুধু ঝুঁকিপূর্ণ (&lt;৫০%)
              </button>
            </div>
            <label className="md:col-span-3 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-xs">
              <span className="text-slate-600 dark:text-slate-400 font-semibold shrink-0">
                তারিখ:
              </span>
              <input
                type="date"
                value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)}
                className="w-full bg-transparent text-slate-900 dark:text-slate-100 font-medium outline-none"
              />
            </label>
            <label className="md:col-span-5 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-xs">
              <span className="text-slate-600 dark:text-slate-400 font-semibold shrink-0">
                বিষয়:
              </span>
              <input
                type="text"
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                className="w-full bg-transparent text-slate-900 dark:text-slate-100 font-medium outline-none"
              />
            </label>
          </div>
        </div>

        {/* Archival A4 Printable Sheet (Dark-Mode Proof) */}
        <div className="bg-white text-slate-900 p-4 sm:p-6 print:p-2 space-y-4 print:space-y-2.5">
          {/* Top Accent Bar */}
          <div
            aria-hidden="true"
            className="h-1.5 w-full rounded-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800 print:h-1 print:rounded-none"
          />

          {/* Official DPE Responsive Header */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between print:flex-row print:items-center print:justify-between gap-3 pb-3 border-b-2 border-bd-green-800/25 print:pb-2">
            <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt="বিদ্যালয়ের লোগো"
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain border border-emerald-200 bg-white p-1 shadow-xs shrink-0 print:w-10 print:h-10"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white shadow-xs flex items-center justify-center shrink-0 print:w-10 print:h-10">
                  <AppLogoMark size={38} />
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="text-xs font-bold tracking-wide text-bd-green-800 leading-snug">
                  গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
                </p>
                <h3 className="text-lg sm:text-xl font-heading font-extrabold text-slate-900 tracking-tight leading-snug print:text-base">
                  {school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়"}
                </h3>
                <p className="text-xs sm:text-sm font-semibold text-amber-900 leading-snug">
                  {audience === "atRisk"
                    ? "ঝুঁকিপূর্ণ শিক্ষার্থীদের অভিভাবক যোগাযোগ ও ফলো-আপ শিট"
                    : "অভিভাবক সমাবেশ উপস্থিতি ও যোগাযোগ রেজিস্টার"}{" "}
                  • শিক্ষাবর্ষ {toBn(school?.academicYear || "2026")}
                </p>
                {agenda.trim() && (
                  <p className="text-xs text-slate-600 font-medium leading-snug">
                    আলোচ্য বিষয়: {agenda}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 xl:justify-end print:justify-end shrink-0">
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300/90 text-bd-green-950 text-xs font-heading font-bold whitespace-nowrap">
                শ্রেণি: {classConfig.name}
              </span>
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300/90 text-amber-950 text-xs font-bold whitespace-nowrap">
                {getTermLabel(evalTerm)}
              </span>
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300/90 text-slate-800 text-xs font-bold tabular-nums whitespace-nowrap">
                তারিখ: {formattedDateBn}
              </span>
            </div>
          </div>

          {/* Table */}
          {rows.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-600 border border-dashed border-slate-300 rounded-xl">
              এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
            </div>
          ) : (
            <div className="w-full overflow-x-auto rounded-xl border border-slate-300 print:overflow-visible print:rounded-none">
              <table className="w-full border-collapse text-xs sm:text-sm print:text-xs">
                <thead>
                  <tr className="bg-emerald-50 text-bd-green-950 border-b-2 border-bd-green-800">
                    <th className="border border-slate-300 px-2 py-2 text-center font-heading font-extrabold w-12">
                      রোল
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-left font-heading font-extrabold">
                      শিক্ষার্থীর নাম
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-left font-heading font-extrabold">
                      অভিভাবক ও মোবাইল
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-left font-heading font-extrabold">
                      ফলাফল ও দুর্বল বিষয়
                    </th>
                    <th className="border border-slate-300 px-2 py-2 text-center font-heading font-extrabold whitespace-nowrap w-20">
                      উপস্থিতি
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-center font-heading font-extrabold w-36 print:w-32">
                      অভিভাবকের স্বাক্ষর
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ student, avg, result, grade, weakest }) => {
                    const phone =
                      student.guardianPhone?.trim() || student.phone?.trim();
                    return (
                      <tr
                        key={student.id}
                        className="odd:bg-white even:bg-slate-50/50 print:break-inside-avoid"
                      >
                        <td className="border border-slate-300 px-2 py-2.5 text-center font-bold tabular-nums">
                          {toBn(student.roll)}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2.5 font-semibold text-slate-900">
                          <div>{student.name}</div>
                          {student.village && (
                            <div className="text-micro text-slate-500 font-normal">
                              {student.village}
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2.5">
                          <div className="font-medium text-slate-800">
                            {student.guardian || "—"}
                          </div>
                          {phone && (
                            <div className="text-micro tabular-nums">
                              <a
                                href={`tel:${phone}`}
                                className="text-bd-green-800 underline print:no-underline print:text-slate-700"
                              >
                                {toBn(phone)}
                              </a>
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2.5 tabular-nums">
                          {result === "Incomplete" ? (
                            <span className="text-amber-800 font-semibold">
                              মূল্যায়ন বাকি
                            </span>
                          ) : (
                            <div>
                              <span
                                className={`font-bold ${
                                  avg < 50
                                    ? "text-rose-700"
                                    : avg >= 80
                                      ? "text-bd-green-800"
                                      : "text-slate-800"
                                }`}
                              >
                                {toBn(avg.toFixed(1))}% ({grade})
                              </span>
                              {weakest && weakest.pct < 60 && (
                                <div className="text-micro text-rose-700">
                                  দুর্বল: {weakest.subjectName} (
                                  {toBn(Math.round(weakest.pct))}%)
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-300 px-2 py-2.5 text-center font-semibold tabular-nums">
                          {student.attendance != null
                            ? `${toBn(Math.round(student.attendance))}%`
                            : "—"}
                        </td>
                        <td className="border border-slate-300 px-3 py-3.5" />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Official Signature Footer */}
          <div className="pt-8 print:pt-6 grid grid-cols-2 gap-8 text-center text-xs font-semibold text-slate-800 print:break-inside-avoid">
            <div>
              <div className="mx-auto w-44 border-t border-slate-500 pt-1.5">
                শ্রেণি শিক্ষকের স্বাক্ষর ও তারিখ
              </div>
            </div>
            <div>
              <div className="mx-auto w-44 border-t border-slate-500 pt-1.5">
                প্রধান শিক্ষকের স্বাক্ষর ও সিল
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
