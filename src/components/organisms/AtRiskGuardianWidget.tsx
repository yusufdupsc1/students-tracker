import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  buildGuardianFollowupMessage,
  findAtRiskStudents,
} from "../../lib/atRiskStudents";
import { resolveStudentPhone } from "../../lib/guardianOutreach";
import { toBn } from "../../lib/numerals";
import { buildDeviceSmsLink, buildWhatsAppLink } from "../../lib/smsGateway";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  Student,
} from "../../types";
import {
  AlertCircleIcon,
  ReportCardIcon,
  SmsIcon,
  StudentAvatar,
  WhatsAppIcon,
} from "../atoms";

type RiskFilter = "all" | "attendance" | "academic";

export interface AtRiskGuardianWidgetProps {
  readonly students: readonly Student[];
  readonly classes: readonly ClassConfig[];
  readonly scale: GradingScaleRow[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly schoolName?: string | undefined;
}
const INITIAL_LIMIT = 6;
/**
 * Dashboard organism highlighting students with <85% attendance or academic failure
 * with 1-tap Call, free WhatsApp/SMS outreach, and Report Card links.
 */
export function AtRiskGuardianWidget({
  students,
  classes,
  scale,
  attendanceRecords,
  schoolName,
}: AtRiskGuardianWidgetProps) {
  const [filter, setFilter] = useState<RiskFilter>("all");
  const [expanded, setExpanded] = useState(false);
  const allFlagged = useMemo(
    () =>
      findAtRiskStudents({
        students,
        classes,
        scale,
        attendanceRecords,
      }),
    [students, classes, scale, attendanceRecords],
  );
  const filtered = useMemo(() => {
    if (filter === "attendance")
      return allFlagged.filter((i) => i.lowAttendance);
    if (filter === "academic") return allFlagged.filter((i) => i.academicFail);
    return allFlagged;
  }, [allFlagged, filter]);

  if (allFlagged.length === 0) return null;

  const lowAttCount = allFlagged.filter((i) => i.lowAttendance).length;
  const failCount = allFlagged.filter((i) => i.academicFail).length;
  const visible = expanded ? filtered : filtered.slice(0, INITIAL_LIMIT);

  return (
    <section className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 p-4 lg:p-5 shadow-soft space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-gray-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
            <AlertCircleIcon size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm sm:text-base leading-snug">
              মনোযোগ প্রয়োজন ও অভিভাবক যোগাযোগ ({toBn(allFlagged.length)} জন)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              এনসিটিবি ২০২৬ শর্ত অনুযায়ী &lt;৮৫% উপস্থিতি বা অনুত্তীর্ণ শিক্ষার্থী
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          {(
            [
              ["all", `সবাই (${toBn(allFlagged.length)})`],
              ["attendance", `উপস্থিতি <৮৫% (${toBn(lowAttCount)})`],
              ["academic", `অনুত্তীর্ণ (${toBn(failCount)})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setFilter(key);
                setExpanded(false);
              }}
              className={`px-2.5 py-1.5 rounded-lg border transition-all whitespace-nowrap cursor-pointer ${
                filter === key
                  ? "bg-rose-700 text-white border-rose-700"
                  : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-gray-200 dark:border-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {visible.map((item) => {
          const phoneVal = resolveStudentPhone(item.student);
          const waMsg = buildGuardianFollowupMessage({
            student: item.student,
            className: item.className,
            schoolName,
            attendancePct: item.attendancePct,
            academicFail: item.academicFail,
          });
          return (
            <div
              key={item.student.id}
              className="rounded-xl border border-gray-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <StudentAvatar
                  name={item.student.name}
                  photoUrl={item.student.photoUrl}
                  size="sm"
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-heading font-bold text-sm text-gray-900 dark:text-slate-100 truncate">
                      {item.student.name}
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      ({item.className} • রোল {toBn(item.student.roll)})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.lowAttendance && item.attendancePct != null && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-micro font-bold tabular-nums">
                        উপস্থিতি {toBn(item.attendancePct)}%
                      </span>
                    )}
                    {item.academicFail && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-micro font-bold">
                        অনুত্তীর্ণ ({toBn(item.avgPct.toFixed(0))}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {phoneVal.valid && phoneVal.normalizedLocal && (
                  <a
                    href={`tel:${phoneVal.normalizedLocal}`}
                    className="inline-flex items-center justify-center px-2.5 py-1.5 min-h-[36px] rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-gray-800 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    কল
                  </a>
                )}
                {phoneVal.valid && phoneVal.whatsappNumber && (
                  <a
                    href={buildWhatsAppLink(phoneVal.whatsappNumber, waMsg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-whatsapp hover:opacity-90 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <WhatsAppIcon size={14} />
                    <span>WhatsApp</span>
                  </a>
                )}
                {phoneVal.valid && phoneVal.normalizedLocal && (
                  <a
                    href={buildDeviceSmsLink(phoneVal.normalizedLocal, waMsg)}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-bd-green-700/30 bg-emerald-50 dark:bg-emerald-950/50 text-bd-green-900 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap"
                  >
                    <SmsIcon size={14} />
                    <span>SMS</span>
                  </a>
                )}
                <Link
                  to={`/app/report-card?classId=${item.student.classId}&studentId=${encodeURIComponent(item.student.id)}`}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-bd-green-50 dark:bg-emerald-950/50 border border-bd-green-700/30 text-bd-green-900 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap"
                >
                  <ReportCardIcon size={14} />
                  <span>কার্ড</span>
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length > INITIAL_LIMIT && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-semibold text-bd-green-800 dark:text-emerald-400 hover:underline px-3 py-1.5 rounded-lg cursor-pointer"
          >
            {expanded
              ? "কম দেখান"
              : `আরও ${toBn(filtered.length - INITIAL_LIMIT)} জন দেখান`}
          </button>
        </div>
      )}
    </section>
  );
}
