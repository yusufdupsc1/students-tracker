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
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4 lg:p-6 print:static print:inset-auto print:block print:bg-white print:p-0 print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-labelledby="parent-meeting-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-dvh sm:h-auto sm:max-h-[92dvh] flex flex-col rounded-none sm:rounded-3xl bg-slate-100 dark:bg-slate-950 border-0 sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden print:h-auto print:max-h-none print:max-w-none print:rounded-none print:border-0 print:shadow-none print:bg-white print:overflow-visible"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Slim Sticky Action Header (Screen Only) */}
        <div className="no-print shrink-0 flex items-center justify-between gap-2.5 px-3.5 py-3 sm:px-5 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="min-w-0 flex-1">
            <h2
              id="parent-meeting-sheet-title"
              className="text-sm sm:text-lg font-heading font-extrabold text-slate-900 dark:text-slate-100 leading-snug break-words"
            >
              অভিভাবক সমাবেশ রেজিস্টার (A4)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium tabular-nums truncate">
              {classConfig.name} শ্রেণি • {getTermLabel(evalTerm)} •{" "}
              {toBn(rows.length)} জন শিক্ষার্থী
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={rows.length === 0}
              className="min-h-11 px-3.5 sm:px-4 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs sm:text-sm font-heading font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট</span>
              <span className="hidden sm:inline">করুন</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="w-11 h-11 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <CloseIcon size={18} />
            </button>
          </div>
        </div>

        {/* Dedicated Smooth-Scrolling Body (Controls + A4 Paper Preview) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-5 space-y-4 print:overflow-visible print:p-0 print:space-y-0">
          {/* Refined Filter & Metadata Control Strip (Scrolls cleanly with page on mobile) */}
          <div className="no-print rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 sm:p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
              <div className="md:col-span-4 inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setAudience("all")}
                  className={`flex-1 min-h-10 px-2.5 py-1.5 rounded-lg text-xs font-heading font-bold transition-colors cursor-pointer ${
                    audience === "all"
                      ? "bg-bd-green-800 text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                  }`}
                >
                  সকল শিক্ষার্থী ({toBn(students.length)})
                </button>
                <button
                  type="button"
                  onClick={() => setAudience("atRisk")}
                  className={`flex-1 min-h-10 px-2.5 py-1.5 rounded-lg text-xs font-heading font-bold transition-colors cursor-pointer ${
                    audience === "atRisk"
                      ? "bg-rose-700 text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                  }`}
                >
                  শুধু ঝুঁকিপূর্ণ (&lt;৫০%)
                </button>
              </div>

              <label className="md:col-span-3 flex items-center gap-2 min-h-11 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 focus-within:border-bd-green-700 focus-within:ring-2 focus-within:ring-bd-green-700/20 text-xs transition-[border-color,box-shadow]">
                <span className="text-slate-600 dark:text-slate-300 font-heading font-bold shrink-0">
                  তারিখ:
                </span>
                <input
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="w-full min-w-0 bg-transparent dark:bg-transparent text-slate-900 dark:text-slate-100 font-semibold tabular-nums outline-none [color-scheme:light] dark:[color-scheme:dark]"
                />
              </label>

              <label className="md:col-span-5 flex items-center gap-2 min-h-11 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 focus-within:border-bd-green-700 focus-within:ring-2 focus-within:ring-bd-green-700/20 text-xs transition-[border-color,box-shadow]">
                <span className="text-slate-600 dark:text-slate-300 font-heading font-bold shrink-0">
                  বিষয়:
                </span>
                <input
                  type="text"
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  placeholder="সমাবেশের আলোচ্য বিষয় লিখুন…"
                  className="w-full min-w-0 bg-transparent dark:bg-transparent text-slate-900 dark:text-slate-100 font-medium placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none"
                />
              </label>
            </div>
          </div>

          {/* Archival A4 Printable Paper Sheet (100% Dark-Mode-Proof Light Paper) */}
          <div className="doc-cert-sheet bg-white dark:bg-white text-slate-900 dark:text-slate-900 rounded-2xl border border-slate-200 dark:border-slate-300 shadow-md p-4 sm:p-6 print:rounded-none print:border-0 print:shadow-none print:p-2 space-y-4 print:space-y-2.5">
            {/* Top National Heritage Accent Bar */}
            <div
              aria-hidden="true"
              className="h-1.5 w-full rounded-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800 print:h-1 print:rounded-none"
            />

            {/* Official DPE Responsive Header */}
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between print:flex-row print:items-center print:justify-between gap-3 pb-3.5 border-b-2 border-bd-green-800/25 dark:border-bd-green-800/25 print:pb-2">
              <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
                {safeLogoUrl ? (
                  <img
                    src={safeLogoUrl}
                    alt="বিদ্যালয়ের লোগো"
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain border border-emerald-200 dark:border-emerald-200 bg-white dark:bg-white p-1 shadow-xs shrink-0 print:w-10 print:h-10"
                  />
                ) : (
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-emerald-200 dark:border-emerald-200 bg-emerald-50 dark:bg-emerald-50 shadow-xs flex items-center justify-center shrink-0 print:w-10 print:h-10">
                    <AppLogoMark size={38} />
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-0.5">
                  <p className="text-xs font-bold tracking-wide text-bd-green-800 dark:text-bd-green-800 leading-snug">
                    গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
                  </p>
                  <h3 className="text-lg sm:text-xl font-heading font-extrabold text-slate-900 dark:text-slate-900 tracking-tight leading-snug print:text-base">
                    {school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়"}
                  </h3>
                  <p className="text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-800 leading-snug">
                    {audience === "atRisk"
                      ? "ঝুঁকিপূর্ণ শিক্ষার্থীদের অভিভাবক যোগাযোগ ও ফলো-আপ শিট"
                      : "অভিভাবক সমাবেশ উপস্থিতি ও যোগাযোগ রেজিস্টার"}{" "}
                    • শিক্ষাবর্ষ {toBn(school?.academicYear || "2026")}
                  </p>
                  {agenda.trim() && (
                    <p className="text-xs text-slate-700 dark:text-slate-700 font-medium leading-snug">
                      আলোচ্য বিষয়: {agenda}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 xl:justify-end print:justify-end shrink-0">
                <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-50 border border-emerald-300 dark:border-emerald-300 text-bd-green-950 dark:text-bd-green-950 text-xs font-heading font-bold whitespace-nowrap">
                  শ্রেণি: {classConfig.name}
                </span>
                <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-50 border border-amber-300 dark:border-amber-300 text-amber-950 dark:text-amber-950 text-xs font-bold whitespace-nowrap">
                  {getTermLabel(evalTerm)}
                </span>
                <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-100 border border-slate-300 dark:border-slate-300 text-slate-900 dark:text-slate-900 text-xs font-bold tabular-nums whitespace-nowrap">
                  তারিখ: {formattedDateBn}
                </span>
              </div>
            </div>

            {/* Mobile Horizontal Scroll Hint */}
            {rows.length > 0 && (
              <p className="no-print sm:hidden text-xs font-semibold text-slate-600 dark:text-slate-600 flex items-center justify-between bg-slate-50 dark:bg-slate-50 border border-slate-200 dark:border-slate-200 rounded-lg px-3 py-1.5">
                <span>মোট {toBn(rows.length)} জন শিক্ষার্থী</span>
                <span className="text-bd-green-800 dark:text-bd-green-800">
                  ডানে স্ক্রল করুন →
                </span>
              </p>
            )}

            {/* Table */}
            {rows.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-700 dark:text-slate-700 border border-dashed border-slate-300 dark:border-slate-300 rounded-xl bg-slate-50 dark:bg-slate-50">
                এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
              </div>
            ) : (
              <div className="w-full overflow-x-auto overscroll-x-contain rounded-xl border border-slate-300 dark:border-slate-300 print:overflow-visible print:rounded-none">
                <table className="w-full min-w-[640px] print:min-w-0 border-collapse text-xs sm:text-sm print:text-xs">
                  <thead>
                    <tr className="bg-bd-green-900 dark:bg-bd-green-900 text-white dark:text-white border-b-2 border-bd-green-950 dark:border-bd-green-950">
                      <th className="border border-bd-green-800 dark:border-bd-green-800 px-2.5 py-2.5 text-center font-heading font-bold w-14 text-white dark:text-white">
                        রোল
                      </th>
                      <th className="border border-bd-green-800 dark:border-bd-green-800 px-3 py-2.5 text-left font-heading font-bold text-white dark:text-white">
                        শিক্ষার্থীর নাম
                      </th>
                      <th className="border border-bd-green-800 dark:border-bd-green-800 px-3 py-2.5 text-left font-heading font-bold text-white dark:text-white">
                        অভিভাবক ও মোবাইল
                      </th>
                      <th className="border border-bd-green-800 dark:border-bd-green-800 px-3 py-2.5 text-left font-heading font-bold text-white dark:text-white">
                        ফলাফল ও দুর্বল বিষয়
                      </th>
                      <th className="border border-bd-green-800 dark:border-bd-green-800 px-2.5 py-2.5 text-center font-heading font-bold whitespace-nowrap w-20 text-white dark:text-white">
                        উপস্থিতি
                      </th>
                      <th className="border border-bd-green-800 dark:border-bd-green-800 px-3 py-2.5 text-center font-heading font-bold w-36 print:w-32 text-white dark:text-white">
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
                          className="odd:bg-white dark:odd:bg-white even:bg-slate-50 dark:even:bg-slate-50 print:break-inside-avoid"
                        >
                          <td className="border border-slate-300 dark:border-slate-300 px-2.5 py-2.5 text-center font-bold tabular-nums text-slate-900 dark:text-slate-900">
                            {toBn(student.roll)}
                          </td>
                          <td className="border border-slate-300 dark:border-slate-300 px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-900">
                            <div>{student.name}</div>
                            {student.village && (
                              <div className="text-micro text-slate-600 dark:text-slate-600 font-normal">
                                {student.village}
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-300 dark:border-slate-300 px-3 py-2.5 text-slate-800 dark:text-slate-800">
                            <div className="font-medium text-slate-900 dark:text-slate-900">
                              {student.guardian || "—"}
                            </div>
                            {phone && (
                              <div className="text-micro tabular-nums mt-0.5">
                                <a
                                  href={`tel:${phone}`}
                                  className="text-bd-green-800 dark:text-bd-green-800 font-semibold underline print:no-underline print:text-slate-700"
                                >
                                  {toBn(phone)}
                                </a>
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-300 dark:border-slate-300 px-3 py-2.5 tabular-nums">
                            {result === "Incomplete" ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-50 border border-amber-300 dark:border-amber-300 text-amber-900 dark:text-amber-900 font-semibold text-xs whitespace-nowrap">
                                মূল্যায়ন বাকি
                              </span>
                            ) : (
                              <div>
                                <span
                                  className={`font-bold ${
                                    avg < 50
                                      ? "text-rose-700 dark:text-rose-700"
                                      : avg >= 80
                                        ? "text-bd-green-800 dark:text-bd-green-800"
                                        : "text-slate-900 dark:text-slate-900"
                                  }`}
                                >
                                  {toBn(avg.toFixed(1))}% ({grade})
                                </span>
                                {weakest && weakest.pct < 60 && (
                                  <div className="text-micro text-rose-700 dark:text-rose-700 font-medium">
                                    দুর্বল: {weakest.subjectName} (
                                    {toBn(Math.round(weakest.pct))}%)
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-300 dark:border-slate-300 px-2.5 py-2.5 text-center font-bold tabular-nums text-slate-900 dark:text-slate-900">
                            {student.attendance != null
                              ? `${toBn(Math.round(student.attendance))}%`
                              : "—"}
                          </td>
                          <td className="border border-slate-300 dark:border-slate-300 px-3 py-3.5" />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Official Signature Footer */}
            <div className="pt-8 print:pt-6 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-8 text-center text-xs font-semibold text-slate-800 dark:text-slate-800 print:break-inside-avoid">
              <div>
                <div className="mx-auto w-48 border-t border-slate-600 dark:border-slate-600 pt-1.5">
                  শ্রেণি শিক্ষকের স্বাক্ষর ও তারিখ
                </div>
              </div>
              <div>
                <div className="mx-auto w-48 border-t border-slate-600 dark:border-slate-600 pt-1.5">
                  প্রধান শিক্ষকের স্বাক্ষর ও সিল
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
