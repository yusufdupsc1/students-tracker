import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useMemo, useState } from "react";
import { toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import { sanitizeStudentPhotoUrl } from "../../lib/studentPhoto";
import type { ClassConfig, School, Student, TermKey } from "../../types";
import { CloseIcon, PrinterIcon } from "../atoms";
import { AppLogoMark } from "../atoms/AppLogoMark";

export interface ExamAdmitSeatModalProps {
  readonly isOpen: boolean;
  readonly school: School | undefined;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly activeTerm: TermKey | "annual";
  readonly onClose: () => void;
}

type PrintLayoutMode = "admit" | "seat";
type DensityMode = "compact" | "spacious";

const EXAM_PRESETS: readonly string[] = [
  "১ম প্রান্তিক মূল্যায়ন",
  "২য় প্রান্তিক মূল্যায়ন",
  "৩য় / বার্ষিক মূল্যায়ন",
  "বার্ষিক মূল্যায়ন",
  "বৃত্তি প্রস্তুতি মডেল টেস্ট",
];

function defaultExamTitleForTerm(term: TermKey | "annual"): string {
  switch (term) {
    case "term1":
      return "১ম প্রান্তিক মূল্যায়ন";
    case "term2":
      return "২য় প্রান্তিক মূল্যায়ন";
    case "term3":
      return "৩য় / বার্ষিক মূল্যায়ন";
    case "annual":
      return "বার্ষিক মূল্যায়ন";
  }
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

function padRollBn(roll: number): string {
  const padded = roll < 10 ? `0${roll}` : `${roll}`;
  return toBn(padded);
}

/**
 * 1-Click Zero-Waste A4 Exam Admit Cards (6 or 4/page) & Desk Seat-Plan Labels (15 or 12/page).
 * Uses `.doc-cert-sheet` archival paper protection so dark mode never inverts print ink,
 * and stretches every A4 sheet to 100% printable height (284mm) with zero wasted paper.
 */
export function ExamAdmitSeatModal({
  isOpen,
  school,
  classConfig,
  students,
  activeTerm,
  onClose,
}: ExamAdmitSeatModalProps) {
  useEscapeKey(onClose, isOpen);
  const [mode, setMode] = useState<PrintLayoutMode>("admit");
  const [density, setDensity] = useState<DensityMode>("compact");
  const [examTitle, setExamTitle] = useState<string>(() =>
    defaultExamTitleForTerm(activeTerm),
  );
  const [roomNo, setRoomNo] = useState<string>("কক্ষ-০১");
  const [examStartDate, setExamStartDate] = useState<string>("");
  const [rollFrom, setRollFrom] = useState<string>("");
  const [rollTo, setRollTo] = useState<string>("");

  const filteredStudents = useMemo(() => {
    const minRoll = rollFrom.trim() ? Number(rollFrom.trim()) : null;
    const maxRoll = rollTo.trim() ? Number(rollTo.trim()) : null;
    return [...students]
      .filter((s) => {
        if (minRoll !== null && Number.isFinite(minRoll) && s.roll < minRoll) {
          return false;
        }
        if (maxRoll !== null && Number.isFinite(maxRoll) && s.roll > maxRoll) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.roll - b.roll);
  }, [students, rollFrom, rollTo]);

  const cardsPerPage =
    mode === "admit"
      ? density === "compact"
        ? 6
        : 4
      : density === "compact"
        ? 15
        : 12;

  const pages = useMemo(
    () => chunkArray(filteredStudents, cardsPerPage),
    [filteredStudents, cardsPerPage],
  );

  if (!isOpen) return null;

  const schoolName = school?.name || "সরকারি প্রাথমিক বিদ্যালয়";
  const locationParts = [school?.upazila, school?.district].filter(Boolean);
  const schoolLocation = locationParts.join(", ");
  const academicYear = toBn(
    school?.academicYear || String(new Date().getFullYear()),
  );
  const safeLogo = validateLogoDataUrl(school?.logoUrl);
  const safeHeadSig = validateLogoDataUrl(school?.headTeacherSignatureUrl);
  const safeSchoolSeal = validateLogoDataUrl(school?.schoolSealUrl);
  const isCompactAdmit = mode === "admit" && density === "compact";
  const isCompactSeat = mode === "seat" && density === "compact";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="পরীক্ষার প্রবেশপত্র ও আসন বিন্যাস প্রিন্ট"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs overflow-y-auto print:static print:inset-auto print:bg-white print:backdrop-blur-none print:overflow-visible"
    >
      {/* Slim Sticky Top Action Bar (never blocks mobile scroll) */}
      <div className="no-print sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-700 shadow-xs">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-lg font-heading font-extrabold text-bd-green-900 dark:text-emerald-200 truncate">
              প্রবেশপত্র ও সিট-প্ল্যান (A4)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
              {classConfig.name} •{" "}
              <b className="text-slate-900 dark:text-slate-100 tabular-nums">
                {toBn(filteredStudents.length)} জন
              </b>{" "}
              •{" "}
              <b className="text-bd-green-800 dark:text-emerald-300 tabular-nums">
                {toBn(pages.length)} পৃষ্ঠা A4
              </b>{" "}
              ({toBn(cardsPerPage)}টি/পাতা)
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={filteredStudents.length === 0}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-heading font-semibold shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <PrinterIcon size={14} className="shrink-0" />
              <span>প্রিন্ট (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Filter Controls (scrolls naturally out of view on mobile) */}
      <div className="no-print bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-3 space-y-3">
          {/* Mode Toggle + Density + Exam Controls */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-4 space-y-1">
              <div
                role="group"
                aria-label="প্রিন্ট ফরম্যাট নির্বাচন"
                className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700"
              >
                <button
                  type="button"
                  aria-pressed={mode === "admit"}
                  onClick={() => setMode("admit")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all ${
                    mode === "admit"
                      ? "bg-bd-green-800 text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                  }`}
                >
                  প্রবেশপত্র
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "seat"}
                  onClick={() => setMode("seat")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all ${
                    mode === "seat"
                      ? "bg-bd-green-800 text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                  }`}
                >
                  বেঞ্চ সিট-প্ল্যান
                </button>
              </div>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="admit-exam-title"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                পরীক্ষার নাম
              </label>
              <input
                id="admit-exam-title"
                list="exam-title-presets"
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <datalist id="exam-title-presets">
                {EXAM_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="admit-room-no"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                কক্ষ নং
              </label>
              <input
                id="admit-room-no"
                type="text"
                value={roomNo}
                onChange={(e) => setRoomNo(e.target.value)}
                placeholder="কক্ষ-০১"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="md:col-span-3 grid grid-cols-2 gap-1.5">
              <div>
                <label
                  htmlFor="admit-roll-from"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  রোল থেকে
                </label>
                <input
                  id="admit-roll-from"
                  type="number"
                  min={1}
                  value={rollFrom}
                  onChange={(e) => setRollFrom(e.target.value)}
                  placeholder="সব"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="admit-roll-to"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  পর্যন্ত
                </label>
                <input
                  id="admit-roll-to"
                  type="number"
                  min={1}
                  value={rollTo}
                  onChange={(e) => setRollTo(e.target.value)}
                  placeholder="সব"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Paper Density & Optional Start Date Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                কাগজ বিন্যাস:
              </span>
              <div
                role="group"
                aria-label="প্রতি পাতায় কার্ড সংখ্যা"
                className="inline-flex gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700"
              >
                <button
                  type="button"
                  aria-pressed={density === "compact"}
                  onClick={() => setDensity("compact")}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    density === "compact"
                      ? "bg-bd-green-800 text-white"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60"
                  }`}
                >
                  {mode === "admit" ? "৬টি/A4 (সাশ্রয়ী)" : "১৫টি/A4 (সাশ্রয়ী)"}
                </button>
                <button
                  type="button"
                  aria-pressed={density === "spacious"}
                  onClick={() => setDensity("spacious")}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    density === "spacious"
                      ? "bg-bd-green-800 text-white"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60"
                  }`}
                >
                  {mode === "admit" ? "৪টি/A4 (বড়)" : "১২টি/A4 (বড়)"}
                </button>
              </div>
            </div>

            {mode === "admit" && (
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="admit-start-date"
                  className="font-semibold text-slate-700 dark:text-slate-300"
                >
                  শুরুর তারিখ (ঐচ্ছিক):
                </label>
                <input
                  id="admit-start-date"
                  type="text"
                  value={examStartDate}
                  onChange={(e) => setExamStartDate(e.target.value)}
                  placeholder="যেমন: ১৫ ডিসেম্বর ২০২৬"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Printable A4 Pages Container */}
      <div className="max-w-4xl mx-auto p-3 sm:p-6 space-y-6 print:max-w-none print:p-0 print:space-y-0 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        {filteredStudents.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
            নির্বাচিত রোল সীমায় কোনো শিক্ষার্থী পাওয়া যায়নি।
          </div>
        ) : (
          pages.map((pageStudents, pageIdx) => {
            const isLastPage = pageIdx === pages.length - 1;
            const gridClass =
              mode === "admit"
                ? isCompactAdmit
                  ? "exam-admit-grid-6 grid grid-cols-1 md:grid-cols-2 md:grid-rows-3 gap-3 md:gap-2.5 h-full"
                  : "exam-admit-grid-4 grid grid-cols-1 md:grid-cols-2 md:grid-rows-2 gap-3.5 h-full"
                : isCompactSeat
                  ? "exam-seat-grid-15 grid grid-cols-2 sm:grid-cols-3 md:grid-rows-5 gap-2.5 md:gap-2 h-full"
                  : "exam-seat-grid-12 grid grid-cols-2 sm:grid-cols-3 md:grid-rows-4 gap-2.5 h-full";

            return (
              <div
                key={`page-${pageIdx}`}
                className={`doc-cert-sheet exam-a4-sheet bg-white text-slate-900 rounded-2xl shadow-xl ring-1 ring-slate-200 p-3 sm:p-4 md:aspect-[210/297] print:rounded-none print:shadow-none print:ring-0 print:p-0 ${
                  isLastPage ? "" : "print:break-after-page"
                }`}
              >
                <div className={gridClass}>
                  {mode === "admit"
                    ? pageStudents.map((student) => {
                        const safePhoto = sanitizeStudentPhotoUrl(
                          student.photoUrl,
                        );
                        const initial = student.name.trim().charAt(0) || "শ";

                        return (
                          <article
                            key={student.id}
                            className="h-full border border-dashed border-slate-400 rounded-xl p-[3px] bg-white break-inside-avoid flex flex-col"
                          >
                            <div className="h-full border-[1.5px] border-bd-green-800 rounded-lg overflow-hidden bg-white flex flex-col justify-between">
                              <div>
                                {/* Slim Sovereign Emerald-Gold Top Accent Ribbon */}
                                <div
                                  aria-hidden="true"
                                  className="h-[3px] w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800"
                                />

                                {/* Institutional Header — Crisp Archival Mint Tint + Deep Ink */}
                                <div className="bg-emerald-50 px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-emerald-200">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {safeLogo ? (
                                      <img
                                        src={safeLogo}
                                        alt={schoolName}
                                        className="w-7 h-7 rounded-full object-contain bg-white ring-1 ring-emerald-700/30 p-0.5 shrink-0"
                                      />
                                    ) : (
                                      <AppLogoMark className="w-7 h-7 shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <p className="text-xs font-heading font-extrabold text-bd-green-950 leading-tight truncate">
                                        {schoolName}
                                      </p>
                                      {schoolLocation && (
                                        <p className="text-micro font-semibold text-slate-700 leading-tight truncate">
                                          {schoolLocation}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  <span className="shrink-0 px-2 py-0.5 rounded bg-amber-50 border border-amber-500 text-amber-950 text-micro font-heading font-extrabold tracking-wide">
                                    প্রবেশপত্র
                                  </span>
                                </div>

                                {/* Exam & Room Banner */}
                                <div className="bg-amber-50/50 border-b border-amber-200 px-2.5 py-1 flex items-center justify-between gap-2 text-xs">
                                  <span className="font-heading font-bold text-bd-green-950 truncate">
                                    {examTitle || "প্রান্তিক মূল্যায়ন"} —{" "}
                                    {academicYear}
                                  </span>
                                  {roomNo.trim() && (
                                    <span className="shrink-0 font-bold text-amber-950 bg-white border border-amber-500 px-1.5 py-0.5 rounded text-micro leading-none">
                                      {roomNo.trim()}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Student Identity Body */}
                              <div
                                className={`flex-1 flex items-center justify-between gap-2.5 ${
                                  isCompactAdmit ? "px-2.5 py-1.5" : "px-3 py-3"
                                }`}
                              >
                                <dl className="space-y-1 text-xs flex-1 min-w-0">
                                  <div className="flex items-baseline gap-1.5 pb-0.5 border-b border-dotted border-slate-300">
                                    <dt className="text-slate-700 font-semibold shrink-0">
                                      নাম:
                                    </dt>
                                    <dd className="font-heading font-extrabold text-slate-950 truncate">
                                      {student.name}
                                    </dd>
                                  </div>
                                  <div className="flex items-baseline gap-1.5 pb-0.5 border-b border-dotted border-slate-300">
                                    <dt className="text-slate-700 font-semibold shrink-0">
                                      শ্রেণি:
                                    </dt>
                                    <dd className="font-bold text-slate-900">
                                      {classConfig.name}
                                      {student.section
                                        ? ` (শাখা: ${student.section})`
                                        : ""}
                                    </dd>
                                  </div>
                                  <div className="flex items-baseline gap-1.5 pb-0.5 border-b border-dotted border-slate-300">
                                    <dt className="text-slate-700 font-semibold shrink-0">
                                      অভিভাবক:
                                    </dt>
                                    <dd className="font-medium text-slate-800 truncate">
                                      {student.guardian || "—"}
                                    </dd>
                                  </div>
                                  {examStartDate.trim() && (
                                    <div className="flex items-baseline gap-1.5">
                                      <dt className="text-slate-700 font-semibold shrink-0">
                                        শুরু:
                                      </dt>
                                      <dd className="font-bold text-bd-green-950">
                                        {examStartDate.trim()}
                                      </dd>
                                    </div>
                                  )}
                                </dl>

                                {/* Portrait + High-Contrast Print-Friendly Roll Crest */}
                                <div className="flex flex-col items-center gap-1 shrink-0">
                                  <div
                                    className={`${
                                      isCompactAdmit ? "w-12 h-14" : "w-16 h-20"
                                    } rounded-lg border border-slate-400 bg-slate-50 overflow-hidden flex items-center justify-center`}
                                  >
                                    {safePhoto ? (
                                      <img
                                        src={safePhoto}
                                        alt={student.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <span className="text-base font-heading font-extrabold text-bd-green-900">
                                        {initial}
                                      </span>
                                    )}
                                  </div>
                                  <div className="px-2 py-0.5 rounded-md bg-white border-2 border-bd-green-800 text-bd-green-950 text-xs font-heading font-black tabular-nums leading-tight">
                                    রোল: {padRollBn(student.roll)}
                                  </div>
                                </div>
                              </div>

                              {/* Rules & Dual Signature Footer (div, never footer, for print.css compatibility) */}
                              <div className="px-2.5 pb-1.5 pt-1 border-t border-emerald-200 bg-slate-50 space-y-1">
                                <p className="text-micro text-slate-700 leading-tight">
                                  <b className="text-bd-green-950">নির্দেশনা:</b>{" "}
                                  পরীক্ষা শুরুর ১৫ মিনিট পূর্বে প্রবেশপত্রসহ নির্ধারিত
                                  আসনে বসতে হবে।
                                </p>
                                <div className="grid grid-cols-2 gap-3 pt-1 items-end">
                                  <div className="text-center">
                                    <div
                                      className={`${
                                        isCompactAdmit ? "h-5" : "h-8"
                                      } flex items-end justify-center`}
                                    />
                                    <div className="border-t border-slate-600 pt-0.5 text-micro font-bold text-slate-900">
                                      শ্রেণি শিক্ষক
                                    </div>
                                  </div>
                                  <div className="text-center">
                                    <div
                                      className={`${
                                        isCompactAdmit ? "h-5" : "h-8"
                                      } flex items-end justify-center gap-1`}
                                    >
                                      {safeSchoolSeal && (
                                        <img
                                          src={safeSchoolSeal}
                                          alt="বিদ্যালয়ের সিল"
                                          className="h-5 w-5 object-contain opacity-90"
                                        />
                                      )}
                                      {safeHeadSig && (
                                        <img
                                          src={safeHeadSig}
                                          alt="প্রধান শিক্ষকের স্বাক্ষর"
                                          className="h-5 max-w-14 object-contain"
                                        />
                                      )}
                                    </div>
                                    <div className="border-t border-slate-600 pt-0.5 text-micro font-bold text-slate-900">
                                      প্রধান শিক্ষক
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })
                    : pageStudents.map((student) => (
                        <article
                          key={student.id}
                          className="h-full border border-dashed border-slate-400 rounded-xl p-[3px] bg-white break-inside-avoid flex flex-col"
                        >
                          <div className="h-full border-[1.5px] border-bd-green-800 rounded-lg overflow-hidden bg-white flex flex-col justify-between text-center">
                            <div>
                              <div
                                aria-hidden="true"
                                className="h-[3px] w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800"
                              />
                              <div className="bg-emerald-50 border-b border-emerald-200 px-2 py-1">
                                <p className="text-micro font-heading font-extrabold text-bd-green-950 leading-tight truncate">
                                  {schoolName}
                                </p>
                                <p className="text-micro font-semibold text-slate-700 leading-tight truncate">
                                  {examTitle || "প্রান্তিক মূল্যায়ন"} •{" "}
                                  {academicYear}
                                </p>
                              </div>
                            </div>

                            {/* Centerpiece High-Contrast Roll Display (White Paper + Crisp Deep Emerald Frame) */}
                            <div className="mx-2 my-1 flex-1 flex flex-col justify-center rounded-lg border-2 border-bd-green-800 bg-white overflow-hidden">
                              <div className="bg-emerald-50 border-b border-emerald-200 py-0.5 text-micro font-heading font-bold text-bd-green-950 tracking-wide">
                                রোল নম্বর
                              </div>
                              <div className="flex-1 flex items-center justify-center py-0.5">
                                <span
                                  className={`${
                                    isCompactSeat ? "text-3xl" : "text-4xl"
                                  } font-heading font-black text-bd-green-950 leading-none tabular-nums`}
                                >
                                  {padRollBn(student.roll)}
                                </span>
                              </div>
                            </div>

                            {/* Student Name + Class & Room Pills */}
                            <div className="px-2 pb-1.5 pt-0.5 space-y-1">
                              <p className="text-xs font-heading font-extrabold text-slate-950 leading-tight truncate">
                                {student.name}
                              </p>
                              <div className="flex items-center justify-center gap-1 text-micro font-bold">
                                <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-400 text-slate-900 leading-none">
                                  {classConfig.name}
                                  {student.section
                                    ? ` (${student.section})`
                                    : ""}
                                </span>
                                {roomNo.trim() && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-500 text-amber-950 leading-none">
                                    {roomNo.trim()}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                      ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
