import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useState } from "react";
import { computeStudentAttendanceRate } from "../../lib/attendance";
import { toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import type { AttendanceRecord, School, Student } from "../../types";
import { CloseIcon, PrinterIcon } from "../atoms";
import { AppLogoMark } from "../atoms/AppLogoMark";

export interface GuardianNoticeItem {
  readonly student: Student;
  readonly className: string;
  readonly date: string;
  readonly consecutiveAbsentDays: number;
}

export interface GuardianNoticeModalProps {
  readonly isOpen: boolean;
  readonly items: readonly GuardianNoticeItem[];
  readonly school: School | undefined;
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly onClose: () => void;
}

/**
 * Printable Official Guardian Attendance & Stipend Warning Notice
 * (অভিভাবক উপস্থিতি ও উপবৃত্তি সতর্কতা নোটিশ) — Sovereign Paper & Royal
 * Emerald-Gold layout, 2 notices per A4 page with ATEO-ready guardian
 * acknowledgment signature strip.
 */
export function GuardianNoticeModal({
  isOpen,
  items,
  school,
  attendanceRecords,
  onClose,
}: GuardianNoticeModalProps) {
  useEscapeKey(onClose, isOpen && items.length > 0);
  const [meetingNote, setMeetingNote] = useState(
    "আগামী কার্যদিবসে সকাল ১০:০০ ঘটিকায়",
  );

  if (!isOpen || items.length === 0) return null;

  const schoolName = school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";
  const addressLine = [
    school?.village ? `গ্রাম: ${school.village}` : "",
    school?.postOffice ? `পোস্ট: ${school.postOffice}` : "",
    school?.upazila ? `উপজেলা: ${school.upazila}` : "",
    school?.district ? `জেলা: ${school.district}` : "",
  ]
    .filter(Boolean)
    .join(" • ");

  const safeLogoUrl = validateLogoDataUrl(school?.logoUrl);
  const safeSig = validateLogoDataUrl(school?.headTeacherSignatureUrl);
  const safeSeal = validateLogoDataUrl(school?.schoolSealUrl);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="অভিভাবক নোটিশ প্রিন্ট প্রিভিউ"
      className="guardian-notice-modal fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:static print:inset-auto print:bg-white print:p-0 print:block"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-emerald-900/20 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:border-0 print:shadow-none print:rounded-none print:overflow-visible">
        {/* Modal Toolbar (hidden in print) */}
        <div className="no-print px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-heading font-extrabold text-bd-green-900 dark:text-emerald-200">
              অভিভাবক নোটিশ প্রিন্ট ({toBn(items.length)} জন)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              প্রতি A4 পাতায় ২টি নোটিশ — প্রধান শিক্ষকের স্বাক্ষর ও অভিভাবকের প্রাপ্তি
              স্বীকারসহ
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 min-h-10 rounded-xl text-xs sm:text-sm font-heading font-semibold whitespace-nowrap"
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট করুন (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        </div>

        {/* Editable Meeting Schedule Bar (hidden in print) */}
        <div className="no-print px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/50 dark:bg-emerald-950/20 flex flex-col sm:flex-row sm:items-center gap-2">
          <label
            htmlFor="guardian-meeting-note"
            className="text-xs font-semibold text-emerald-950 dark:text-emerald-200 shrink-0"
          >
            সাক্ষাতের তারিখ/সময়:
          </label>
          <input
            id="guardian-meeting-note"
            type="text"
            value={meetingNote}
            onChange={(e) => setMeetingNote(e.target.value)}
            className="flex-1 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
          />
        </div>

        {/* Printable Notices Stack */}
        <div className="guardian-notice-print-area flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-slate-100/70 dark:bg-slate-950/60 print:bg-white print:p-0 print:overflow-visible print:space-y-4">
          {items.map((item) => {
            const stRecords = attendanceRecords.filter(
              (r) => r.studentId === item.student.id,
            );
            const attPct = computeStudentAttendanceRate(
              item.student,
              stRecords,
            ).pct;

            return (
              <article
                key={item.student.id}
                className="guardian-notice-card rounded-2xl border-2 border-emerald-900/25 bg-white text-slate-900 shadow-xs overflow-hidden print:rounded-none print:shadow-none print:border-emerald-900/50"
              >
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 print:h-1"
                />
                <div className="p-4 sm:p-5 print:p-3.5 space-y-3 print:space-y-2">
                  {/* School Header */}
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-emerald-900/20">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {safeLogoUrl ? (
                        <img
                          src={safeLogoUrl}
                          alt="বিদ্যালয়ের লোগো"
                          className="w-10 h-10 rounded-lg object-contain border border-emerald-900/15 p-0.5 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg border border-emerald-900/15 bg-emerald-50/60 flex items-center justify-center shrink-0">
                          <AppLogoMark size={28} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-heading font-extrabold text-slate-900 leading-tight truncate">
                          {schoolName}
                        </h3>
                        {addressLine && (
                          <p className="text-xs text-slate-600 truncate">
                            {addressLine}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="inline-block px-2.5 py-0.5 rounded-md bg-rose-50 border border-rose-300 text-rose-900 text-xs font-heading font-bold">
                        অভিভাবক সতর্কতা নোটিশ
                      </span>
                      <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                        তারিখ: {toBn(item.date)}
                      </p>
                    </div>
                  </div>

                  {/* Student Metadata Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
                    <div>
                      <span className="text-slate-500 block">শিক্ষার্থী</span>
                      <span className="font-bold text-slate-900">
                        {item.student.name}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">শ্রেণি ও রোল</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {item.className} • রোল {toBn(item.student.roll)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">অনুপস্থিতি</span>
                      <span className="font-bold text-rose-800 tabular-nums">
                        {item.consecutiveAbsentDays >= 2
                          ? `টানা ${toBn(item.consecutiveAbsentDays)} দিন`
                          : "আজ অনুপস্থিত"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">মোট উপস্থিতি</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {attPct != null ? `${toBn(attPct)}%` : "রেকর্ড নেই"}
                      </span>
                    </div>
                  </div>

                  {/* Notice Body */}
                  <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                    সম্মানিত অভিভাবক ({item.student.guardian || "পিতা/মাতা"}
                    ), আপনার সন্তান{" "}
                    <strong className="font-bold text-slate-950">
                      {item.student.name}
                    </strong>{" "}
                    ({item.className}, রোল {toBn(item.student.roll)}){" "}
                    {item.consecutiveAbsentDays >= 2
                      ? `টানা ${toBn(item.consecutiveAbsentDays)} কার্যদিবস`
                      : `${toBn(item.date)} তারিখে`}{" "}
                    বিদ্যালয়ে অনুপস্থিত রয়েছে। প্রাথমিক শিক্ষা উপবৃত্তি ও এনসিটিবি বিধি
                    অনুযায়ী শিক্ষার্থীর নিয়মিত উপস্থিতি (ন্যূনতম ৮০%) বাধ্যতামূলক। অনুগ্রহ
                    করে{" "}
                    <strong className="font-bold text-emerald-950">
                      {meetingNote || "অতিসত্বর"}
                    </strong>{" "}
                    বিদ্যালয়ে এসে শ্রেণি শিক্ষক/প্রধান শিক্ষকের সাথে সাক্ষাৎ করার জন্য
                    অনুরোধ জানানো হলো।
                  </p>

                  {/* Signatures & Guardian Receipt */}
                  <div className="grid grid-cols-2 gap-6 pt-4 text-xs font-bold text-slate-800">
                    <div className="self-end">
                      <div className="border-t border-slate-500 pt-1">
                        অভিভাবকের স্বাক্ষর ও তারিখ (প্রাপ্তি স্বীকার)
                      </div>
                    </div>
                    <div className="self-end text-right">
                      {(safeSig || safeSeal) && (
                        <div className="mb-1 flex items-end justify-end gap-2">
                          {safeSeal && (
                            <img
                              src={safeSeal}
                              alt="বিদ্যালয়ের সীল"
                              className="h-9 w-9 object-contain"
                            />
                          )}
                          {safeSig && (
                            <img
                              src={safeSig}
                              alt="প্রধান শিক্ষকের স্বাক্ষর"
                              className="h-7 max-w-[110px] object-contain"
                            />
                          )}
                        </div>
                      )}
                      <div className="border-t border-slate-500 pt-1">
                        প্রধান শিক্ষক • {school?.headTeacherName || schoolName}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
