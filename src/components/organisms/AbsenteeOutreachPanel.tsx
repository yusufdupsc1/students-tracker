import { useMemo, useState } from "react";
import {
  buildAbsenteeNoticeMessage,
  findAbsenteesForDate,
} from "../../lib/absenteeOutreach";
import { getTodayIsoDate } from "../../lib/attendance";
import {
  buildBulkAbsenteeSmsBody,
  buildBulkDeviceSmsLink,
  buildGuardianFollowupDigest,
  resolveStudentPhone,
} from "../../lib/guardianOutreach";
import { toBn } from "../../lib/numerals";
import { buildDeviceSmsLink, buildWhatsAppLink } from "../../lib/smsGateway";
import type {
  AttendanceRecord,
  ClassConfig,
  School,
  Student,
} from "../../types";
import {
  GuardianNoticeModal,
  type GuardianNoticeItem,
} from "./GuardianNoticeModal";
import {
  AlertCircleIcon,
  CheckIcon,
  PrinterIcon,
  SmsIcon,
  StudentAvatar,
  WhatsAppIcon,
} from "../atoms";

export interface AbsenteeOutreachPanelProps {
  readonly students: readonly Student[];
  readonly classes: readonly ClassConfig[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly schoolName?: string | undefined;
  readonly school?: School | undefined;
}

/**
 * Daily absentee guardian follow-up organism on DailyAttendance:
 * surfaces absentees with consecutive absence streaks and 1-tap Call / WhatsApp / SMS
 * plus 1-tap Bulk Device SMS and clipboard digest copy.
 */
export function AbsenteeOutreachPanel({
  students,
  classes,
  attendanceRecords,
  schoolName,
  school,
}: AbsenteeOutreachPanelProps) {
  const [noticeItems, setNoticeItems] = useState<GuardianNoticeItem[] | null>(
    null,
  );
  const [targetDate, setTargetDate] = useState<string>(() => getTodayIsoDate());
  const [classFilter, setClassFilter] = useState<string>("all");
  const [copiedDigest, setCopiedDigest] = useState(false);

  const absentees = useMemo(
    () =>
      findAbsenteesForDate({
        students,
        classes,
        attendanceRecords,
        targetDate,
      }),
    [students, classes, attendanceRecords, targetDate],
  );
  const visible = useMemo(
    () =>
      classFilter === "all"
        ? absentees
        : absentees.filter((i) => String(i.student.classId) === classFilter),
    [absentees, classFilter],
  );
  const multiDayCount = absentees.filter(
    (i) => i.consecutiveAbsentDays >= 3,
  ).length;

  const bulkSmsInfo = useMemo(() => {
    const phones: string[] = [];
    for (const item of visible) {
      const phoneVal = resolveStudentPhone(item.student);
      if (phoneVal.valid && phoneVal.normalizedLocal) {
        phones.push(phoneVal.normalizedLocal);
      }
    }
    const uniqueCount = new Set(phones).size;
    const href = buildBulkDeviceSmsLink(
      phones,
      buildBulkAbsenteeSmsBody(targetDate, schoolName),
    );
    return { href, count: uniqueCount };
  }, [visible, targetDate, schoolName]);

  const handleCopyDigest = async () => {
    if (visible.length === 0) return;
    const digest = buildGuardianFollowupDigest(
      `অনুপস্থিত শিক্ষার্থী তালিকা (${toBn(targetDate)})`,
      visible.map((item) => {
        const phoneVal = resolveStudentPhone(item.student);
        return {
          name: item.student.name,
          className: item.className,
          roll: item.student.roll,
          phone: phoneVal.valid ? phoneVal.normalizedLocal : undefined,
          detail:
            item.consecutiveAbsentDays >= 2
              ? `টানা ${toBn(item.consecutiveAbsentDays)} দিন অনুপস্থিত`
              : "আজ অনুপস্থিত",
        };
      }),
    );
    try {
      await navigator.clipboard.writeText(digest);
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 2200);
    } catch {
      // Clipboard unavailable in insecure context.
    }
  };

  return (
    <>
      <section className="no-print rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <AlertCircleIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="font-heading font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-snug">
                অনুপস্থিত শিক্ষার্থী ফলো-আপ ({toBn(visible.length)} জন)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                ১-ট্যাপে অভিভাবককে কল, WhatsApp বা বাল্ক SMS পাঠান
                {multiDayCount > 0 && (
                  <span className="ml-1.5 font-bold text-rose-700 dark:text-rose-300">
                    • টানা ৩+ দিন: {toBn(multiDayCount)} জন
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="অনুপস্থিত ফলো-আপ তারিখ"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 min-h-[36px]"
            />
            <div className="relative inline-flex items-center">
              <select
                aria-label="অনুপস্থিত শ্রেণি ফিল্টার"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-3 pr-9 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 min-h-[40px]"
              >
                <option value="all">সকল শ্রেণি</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
            {bulkSmsInfo.href && (
              <a
                href={bulkSmsInfo.href}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-bd-green-700/30 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-bd-green-900 dark:text-emerald-300 text-xs font-heading font-semibold transition-colors whitespace-nowrap"
              >
                <SmsIcon size={14} />
                <span>বাল্ক SMS ({toBn(bulkSmsInfo.count)})</span>
              </a>
            )}
            {visible.length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyDigest()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-heading font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedDigest && <CheckIcon size={13} />}
                <span>{copiedDigest ? "কপি হয়েছে" : "তালিকা কপি"}</span>
              </button>
            )}
            {visible.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setNoticeItems(
                    visible.map((v) => ({
                      student: v.student,
                      className: v.className,
                      date: v.date,
                      consecutiveAbsentDays: v.consecutiveAbsentDays,
                    })),
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-heading font-semibold shadow-xs transition-all whitespace-nowrap cursor-pointer"
              >
                <PrinterIcon size={14} />
                <span>সব নোটিশ প্রিন্ট ({toBn(visible.length)})</span>
              </button>
            )}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 py-2">
            {toBn(targetDate)} তারিখে কোনো অনুপস্থিত শিক্ষার্থী চিহ্নিত নেই।
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {visible.map((item) => {
              const phoneVal = resolveStudentPhone(item.student);
              const notice = buildAbsenteeNoticeMessage({
                student: item.student,
                className: item.className,
                schoolName,
                date: item.date,
                consecutiveAbsentDays: item.consecutiveAbsentDays,
              });
              const isCritical = item.consecutiveAbsentDays >= 3;

              return (
                <div
                  key={item.student.id}
                  className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isCritical
                      ? "border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StudentAvatar
                      name={item.student.name}
                      photoUrl={item.student.photoUrl}
                      size="sm"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-heading font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {item.student.name}
                        </span>
                        <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          ({item.className} • রোল {toBn(item.student.roll)})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-micro font-bold tabular-nums ${
                            isCritical
                              ? "bg-rose-700 text-white"
                              : "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200"
                          }`}
                        >
                          {item.consecutiveAbsentDays >= 2
                            ? `টানা ${toBn(item.consecutiveAbsentDays)} দিন অনুপস্থিত`
                            : "আজ অনুপস্থিত"}
                        </span>
                        {!phoneVal.valid && (
                          <span className="text-micro text-slate-500">
                            মোবাইল নম্বর নেই
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {phoneVal.valid && phoneVal.normalizedLocal && (
                      <>
                        <a
                          href={`tel:${phoneVal.normalizedLocal}`}
                          className="inline-flex items-center justify-center px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap"
                        >
                          কল
                        </a>
                        {phoneVal.whatsappNumber && (
                          <a
                            href={buildWhatsAppLink(
                              phoneVal.whatsappNumber,
                              notice,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-whatsapp hover:opacity-90 text-white text-xs font-semibold whitespace-nowrap"
                          >
                            <WhatsAppIcon size={14} />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        <a
                          href={buildDeviceSmsLink(
                            phoneVal.normalizedLocal,
                            notice,
                          )}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-bd-green-700/30 bg-emerald-50 dark:bg-emerald-950/50 text-bd-green-900 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap"
                        >
                          <SmsIcon size={14} />
                          <span>SMS</span>
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setNoticeItems([
                          {
                            student: item.student,
                            className: item.className,
                            date: item.date,
                            consecutiveAbsentDays: item.consecutiveAbsentDays,
                          },
                        ])
                      }
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/80 text-amber-900 dark:text-amber-200 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <PrinterIcon size={13} />
                      <span>নোটিশ</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <GuardianNoticeModal
        isOpen={Boolean(noticeItems && noticeItems.length > 0)}
        items={noticeItems ?? []}
        school={school}
        attendanceRecords={attendanceRecords}
        onClose={() => setNoticeItems(null)}
      />
    </>
  );
}
