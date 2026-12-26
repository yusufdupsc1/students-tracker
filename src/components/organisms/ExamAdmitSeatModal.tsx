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
 * 1-Click Batch Printable A4 Exam Admit Cards (4/page) & Desk Seat-Plan Labels (12/page).
 * Engineered with Sovereign Paper print-friendly colors: soft emerald/amber tints with
 * high-contrast dark ink so cards print razor-sharp on both color and monochrome printers.
 */
export function ExamAdmitSeatModal({
  isOpen,
  school,
  classConfig,
  students,
  activeTerm,
  onClose,
}: ExamAdmitSeatModalProps) {
  const [mode, setMode] = useState<PrintLayoutMode>("admit");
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

  const cardsPerPage = mode === "admit" ? 4 : 12;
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="পরীক্ষার প্রবেশপত্র ও আসন বিন্যাস প্রিন্ট"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs overflow-y-auto print:static print:inset-auto print:bg-white print:backdrop-blur-none print:overflow-visible"
    >
      {/* Sticky Non-Print Control Toolbar */}
      <div className="no-print sticky top-0 z-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-heading font-extrabold text-bd-green-900 dark:text-emerald-200 truncate">
                পরীক্ষার প্রবেশপত্র ও সিট-প্ল্যান লেবেল (A4)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {classConfig.name} • নির্বাচিত:{" "}
                <b className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {toBn(filteredStudents.length)} জন
                </b>{" "}
                • মোট পৃষ্ঠা:{" "}
                <b className="text-bd-green-800 dark:text-emerald-300 tabular-nums">
                  {toBn(pages.length)} টি A4
                </b>{" "}
                • প্রিন্ট-বান্ধব কালার ও সাদাকালো উপযোগী
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={filteredStudents.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-heading font-semibold shadow-xs transition-colors disabled:opacity-50"
              >
                <PrinterIcon size={14} className="shrink-0" />
                <span>প্রিন্ট করুন (A4)</span>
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

          {/* Mode Toggle + Exam Controls */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-4">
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
                  প্রবেশপত্র (৪টি/A4)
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
                  বেঞ্চ লেবেল (১২টি/A4)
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

          {mode === "admit" && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="admit-start-date"
                  className="font-semibold text-slate-700 dark:text-slate-300"
                >
                  পরীক্ষা শুরুর তারিখ (ঐচ্ছিক):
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
              <span>কাটিং লাইন বরাবর কেটে প্রতিটি শিক্ষার্থীর হাতে দিন।</span>
            </div>
          )}
        </div>
      </div>

      {/* Printable A4 Pages Container */}
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6 print:max-w-none print:p-0 print:space-y-0 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        {filteredStudents.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
            নির্বাচিত রোল সীমায় কোনো শিক্ষার্থী পাওয়া যায়নি।
          </div>
        ) : (
          pages.map((pageStudents, pageIdx) => {
            const isLastPage = pageIdx === pages.length - 1;
            return (
              <div
                key={`page-${pageIdx}`}
                className={`bg-white text-slate-900 rounded-2xl shadow-lg p-5 sm:p-6 print:rounded-none print:shadow-none print:p-3 ${
                  isLastPage ? "" : "print:break-after-page"
                }`}
              >
                {mode === "admit" ? (
                  /* Mode 1: Print-Friendly Sovereign Paper Admit Cards (2x2 = 4 per A4) */
                  <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 print:gap-3">
                    {pageStudents.map((student) => {
                      const safePhoto = sanitizeStudentPhotoUrl(
                        student.photoUrl,
                      );
                      const initial = student.name.trim().charAt(0) || "শ";

                      return (
                        <article
                          key={student.id}
                          className="border-[1.5px] border-dashed border-slate-400 rounded-xl p-1 bg-white break-inside-avoid"
                        >
                          <div className="h-full border-[1.5px] border-bd-green-800 rounded-lg overflow-hidden bg-white flex flex-col justify-between">
                            <div>
                              {/* Slim Sovereign Emerald-Gold Top Accent Hairline (low-ink, high-craft) */}
                              <div
                                aria-hidden="true"
                                className="h-1 w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800"
                              />

                              {/* Light-Tinted Institutional Header (razor-sharp on color & B&W printers) */}
                              <div className="bg-emerald-50/85 px-3 py-2 flex items-center justify-between gap-2 border-b border-emerald-800/25">
                                <div className="flex items-center gap-2 min-w-0">
                                  {safeLogo ? (
                                    <img
                                      src={safeLogo}
                                      alt={schoolName}
                                      className="w-8 h-8 rounded-full object-contain bg-white ring-1 ring-emerald-800/25 p-0.5 shrink-0"
                                    />
                                  ) : (
                                    <AppLogoMark className="w-8 h-8 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-heading font-extrabold text-bd-green-950 leading-tight truncate">
                                      {schoolName}
                                    </p>
                                    {schoolLocation && (
                                      <p className="text-micro font-medium text-emerald-900/80 truncate">
                                        {schoolLocation}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <span className="shrink-0 px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-500/90 text-amber-950 text-micro font-heading font-extrabold tracking-wide">
                                  প্রবেশপত্র
                                </span>
                              </div>

                              {/* Exam & Room Sub-Banner */}
                              <div className="bg-amber-50/55 border-b border-emerald-800/15 px-3 py-1 flex items-center justify-between gap-2 text-xs">
                                <span className="font-heading font-bold text-bd-green-950 truncate">
                                  {examTitle || "প্রান্তিক মূল্যায়ন"} —{" "}
                                  {academicYear}
                                </span>
                                {roomNo.trim() && (
                                  <span className="shrink-0 font-bold text-amber-950 bg-white border border-amber-500/80 px-1.5 py-0.5 rounded text-micro">
                                    {roomNo.trim()}
                                  </span>
                                )}
                              </div>

                              {/* Student Identity Body */}
                              <div className="p-3 flex items-start justify-between gap-3">
                                <dl className="space-y-1.5 text-xs flex-1 min-w-0">
                                  <div className="flex items-baseline gap-1.5 pb-1 border-b border-dotted border-slate-200">
                                    <dt className="text-slate-600 font-medium shrink-0">
                                      নাম:
                                    </dt>
                                    <dd className="font-heading font-extrabold text-slate-950 truncate">
                                      {student.name}
                                    </dd>
                                  </div>
                                  <div className="flex items-baseline gap-1.5 pb-1 border-b border-dotted border-slate-200">
                                    <dt className="text-slate-600 font-medium shrink-0">
                                      শ্রেণি:
                                    </dt>
                                    <dd className="font-semibold text-slate-900">
                                      {classConfig.name}
                                      {student.section
                                        ? ` (শাখা: ${student.section})`
                                        : ""}
                                    </dd>
                                  </div>
                                  <div className="flex items-baseline gap-1.5 pb-1 border-b border-dotted border-slate-200">
                                    <dt className="text-slate-600 font-medium shrink-0">
                                      অভিভাবক:
                                    </dt>
                                    <dd className="text-slate-800 truncate">
                                      {student.guardian || "—"}
                                    </dd>
                                  </div>
                                  {examStartDate.trim() && (
                                    <div className="flex items-baseline gap-1.5">
                                      <dt className="text-slate-600 font-medium shrink-0">
                                        শুরু:
                                      </dt>
                                      <dd className="font-semibold text-bd-green-950">
                                        {examStartDate.trim()}
                                      </dd>
                                    </div>
                                  )}
                                </dl>

                                {/* Portrait + High-Contrast Print-Friendly Roll Badge */}
                                <div className="flex flex-col items-center gap-1.5 shrink-0">
                                  <div className="w-14 h-16 rounded-lg border border-emerald-800/35 bg-emerald-50/40 overflow-hidden flex items-center justify-center">
                                    {safePhoto ? (
                                      <img
                                        src={safePhoto}
                                        alt={student.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <span className="text-lg font-heading font-extrabold text-bd-green-800">
                                        {initial}
                                      </span>
                                    )}
                                  </div>
                                  <div className="px-2.5 py-0.5 rounded-md bg-emerald-50 border-2 border-bd-green-800 text-bd-green-950 text-xs font-heading font-black tabular-nums">
                                    রোল: {padRollBn(student.roll)}
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Rules & Signature Block (div, never footer, for print.css compatibility) */}
                            <div className="px-3 pb-2.5 pt-1.5 border-t border-emerald-800/20 bg-slate-50/60 space-y-2">
                              <p className="text-micro text-slate-700 leading-snug">
                                <b className="text-bd-green-950">নির্দেশনা:</b>{" "}
                                পরীক্ষা শুরুর ১৫ মিনিট পূর্বে প্রবেশপত্রসহ নির্ধারিত
                                আসনে বসতে হবে।
                              </p>
                              <div className="grid grid-cols-2 gap-3 pt-1.5 items-end">
                                <div className="text-center">
                                  <div className="h-7 flex items-end justify-center" />
                                  <div className="border-t border-slate-500 pt-0.5 text-micro font-semibold text-slate-900">
                                    শ্রেণি শিক্ষক
                                  </div>
                                </div>
                                <div className="text-center">
                                  <div className="h-7 flex items-end justify-center gap-1">
                                    {safeSchoolSeal && (
                                      <img
                                        src={safeSchoolSeal}
                                        alt="বিদ্যালয়ের সিল"
                                        className="h-7 w-7 object-contain opacity-90"
                                      />
                                    )}
                                    {safeHeadSig && (
                                      <img
                                        src={safeHeadSig}
                                        alt="প্রধান শিক্ষকের স্বাক্ষর"
                                        className="h-6 max-w-16 object-contain"
                                      />
                                    )}
                                  </div>
                                  <div className="border-t border-slate-500 pt-0.5 text-micro font-semibold text-slate-900">
                                    প্রধান শিক্ষক
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  /* Mode 2: Print-Friendly 3x4 Desk Seat-Plan Labels (12 per A4) */
                  <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-3 print:gap-2.5">
                    {pageStudents.map((student) => (
                      <article
                        key={student.id}
                        className="border-[1.5px] border-dashed border-slate-400 rounded-xl p-1 bg-white break-inside-avoid"
                      >
                        <div className="h-full border border-bd-green-800/80 rounded-lg overflow-hidden bg-white flex flex-col justify-between text-center">
                          <div>
                            <div
                              aria-hidden="true"
                              className="h-1 w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800"
                            />
                            <div className="bg-emerald-50/80 border-b border-emerald-800/15 px-2 py-1.5 space-y-0.5">
                              <p className="text-micro font-heading font-bold text-bd-green-950 truncate">
                                {schoolName}
                              </p>
                              <p className="text-micro text-emerald-900/80 truncate">
                                {examTitle || "প্রান্তিক মূল্যায়ন"} • {academicYear}
                              </p>
                            </div>
                          </div>

                          <div className="mx-2.5 my-2 py-1.5 px-2 rounded-lg bg-emerald-50/60 border-2 border-bd-green-800">
                            <p className="text-micro font-semibold text-emerald-950 tracking-wide">
                              রোল নম্বর
                            </p>
                            <p className="text-3xl font-heading font-black text-bd-green-950 leading-tight tabular-nums mt-0.5">
                              {padRollBn(student.roll)}
                            </p>
                          </div>

                          <div className="px-2.5 pb-2.5 space-y-1">
                            <p className="text-xs font-heading font-extrabold text-slate-950 truncate">
                              {student.name}
                            </p>
                            <div className="flex items-center justify-center gap-1.5 text-micro font-semibold">
                              <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-300 text-slate-900">
                                {classConfig.name}
                                {student.section ? ` (${student.section})` : ""}
                              </span>
                              {roomNo.trim() && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-500/80 text-amber-950">
                                  {roomNo.trim()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
