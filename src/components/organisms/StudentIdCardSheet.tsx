import { toBn } from "../../lib/numerals";
import { resolveStudentDocumentContext } from "../../lib/studentDocuments";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../../types";
import {
  AppLogoMark,
  CalendarIcon,
  ShieldCheckIcon,
  StudentAvatar,
} from "../atoms";

export interface StudentIdCardSheetProps {
  readonly students: readonly Student[];
  readonly school?: School | undefined;
  readonly classes?: readonly ClassConfig[] | undefined;
  readonly scale?: readonly GradingScaleRow[] | undefined;
  readonly attendanceRecords?: readonly AttendanceRecord[] | undefined;
  readonly qrDataUrls: Record<string, string>;
}

function PremiumIdCard({
  student,
  school,
  classes,
  scale,
  attendanceRecords,
  qr,
}: {
  readonly student: Student;
  readonly school?: School | undefined;
  readonly classes?: readonly ClassConfig[] | undefined;
  readonly scale?: readonly GradingScaleRow[] | undefined;
  readonly attendanceRecords?: readonly AttendanceRecord[] | undefined;
  readonly qr?: string | undefined;
}) {
  const ctx = resolveStudentDocumentContext({
    student,
    school,
    classes,
    scale,
    attendanceRecords,
  });

  return (
    <article className="doc-id-card relative min-w-0 max-w-full rounded-2xl overflow-hidden border-2 border-bd-green-800 bg-white text-slate-900 shadow-md print:shadow-none flex flex-col justify-between break-inside-avoid">
      {/* Sovereign Emerald & Gold Header */}
      <div className="bg-gradient-to-br from-bd-green-950 via-bd-green-900 to-emerald-800 text-white px-3 py-2.5 border-b-2 border-amber-400">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-full bg-white p-0.5 flex items-center justify-center shrink-0 ring-1 ring-amber-300">
            {ctx.schoolLogoUrl ? (
              <img
                src={ctx.schoolLogoUrl}
                alt={ctx.schoolName}
                className="w-7 h-7 object-contain rounded-full"
              />
            ) : (
              <AppLogoMark className="w-7 h-7" />
            )}
          </div>
          <div className="min-w-0 leading-tight flex-1">
            <h3 className="font-heading font-extrabold text-xs truncate">
              {ctx.schoolName}
            </h3>
            <p className="text-micro text-emerald-100/90 truncate">
              {ctx.shortLocation}
              {ctx.eiin ? ` • EIIN: ${toBn(ctx.eiin)}` : ""}
            </p>
          </div>
        </div>
      </div>

      {/* Gold-Tinted Identity Strip */}
      <div className="bg-gradient-to-r from-amber-50 via-amber-100/70 to-amber-50 border-b border-amber-300/70 px-3 py-1 flex items-center justify-between gap-2 text-micro font-heading font-extrabold text-bd-green-950">
        <span className="inline-flex items-center gap-1 truncate">
          <ShieldCheckIcon size={12} className="shrink-0 text-bd-green-800" />
          <span>শিক্ষার্থী পরিচয়পত্র</span>
        </span>
        <span className="inline-flex items-center gap-1 text-amber-900 tabular-nums shrink-0">
          <CalendarIcon size={11} className="shrink-0" />
          <span>{toBn(ctx.session)}</span>
        </span>
      </div>

      {/* Center Portrait & Dynamic Badges */}
      <div className="p-3 flex flex-col items-center text-center gap-2 bg-gradient-to-b from-emerald-50/25 via-white to-white">
        <StudentAvatar
          name={student.name}
          photoUrl={student.photoUrl}
          size="lg"
          shape="rounded"
          className="border-2 border-bd-green-800 ring-2 ring-amber-400/80 shadow-sm bg-white"
        />

        <div className="min-w-0 w-full">
          <h4 className="font-heading font-extrabold text-sm text-bd-green-950 truncate">
            {student.name}
          </h4>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-1 text-micro font-bold">
            <span className="px-2 py-0.5 rounded-full bg-bd-green-900 text-white">
              {ctx.className}
              {student.section ? ` (${student.section})` : ""}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-950 border border-amber-300/80 tabular-nums">
              রোল: {toBn(student.roll)}
            </span>
            {student.bloodGroup && (
              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300/70">
                {student.bloodGroup}
              </span>
            )}
          </div>
        </div>

        {/* Dynamic Guardian Info + QR */}
        <div className="w-full pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-left">
          <div className="min-w-0 flex-1 space-y-0.5 text-micro text-slate-700 leading-snug">
            <p className="truncate">
              <span className="font-semibold text-slate-500">অভিভাবক:</span>{" "}
              <b className="text-slate-900">{student.guardian || "—"}</b>
            </p>
            <p className="truncate tabular-nums">
              <span className="font-semibold text-slate-500">জরুরি ফোন:</span>{" "}
              <b className="text-bd-green-900">{toBn(ctx.guardianPhone)}</b>
            </p>
            {student.dob && (
              <p className="truncate tabular-nums">
                <span className="font-semibold text-slate-500">জন্ম:</span>{" "}
                {toBn(student.dob)}
              </p>
            )}
            {ctx.fullAddress !== "—" && (
              <p className="truncate">
                <span className="font-semibold text-slate-500">ঠিকানা:</span>{" "}
                {ctx.fullAddress}
              </p>
            )}
          </div>
          {qr ? (
            <img
              src={qr}
              alt={`${student.name} QR`}
              className="w-14 h-14 shrink-0 rounded-lg border border-bd-green-800/30 p-0.5 bg-white"
            />
          ) : (
            <div className="w-14 h-14 shrink-0 rounded-lg bg-slate-100 animate-pulse" />
          )}
        </div>
      </div>

      {/* Institutional Signature Footer */}
      <div className="px-3 py-1.5 bg-gradient-to-r from-emerald-50 via-white to-amber-50/70 border-t border-bd-green-800/25 flex items-center justify-between gap-2 text-micro">
        <span className="text-slate-600 font-semibold truncate tabular-nums">
          ID: {student.id}
          {ctx.schoolPhone ? ` • ${toBn(ctx.schoolPhone)}` : ""}
        </span>
        <span className="flex flex-col items-center shrink-0">
          {ctx.headTeacherSignatureUrl && (
            <img
              src={ctx.headTeacherSignatureUrl}
              alt="প্রধান শিক্ষকের স্বাক্ষর"
              className="h-5 max-w-[76px] object-contain mb-0.5"
            />
          )}
          <span className="font-heading font-bold text-bd-green-950 border-t border-slate-500 pt-0.5">
            {ctx.headTeacherName ? "প্রধান শিক্ষক" : "স্বাক্ষর"}
          </span>
        </span>
      </div>
    </article>
  );
}

/**
 * Premium printable Student ID Card sheet (responsive grid on all screens + crisp A4 3-col print).
 */
export function StudentIdCardSheet({
  students,
  school,
  classes,
  scale,
  attendanceRecords,
  qrDataUrls,
}: StudentIdCardSheetProps) {
  if (students.length === 0) {
    return (
      <p className="text-sm text-text-secondary py-6 text-center">
        এই শ্রেণিতে কোনো শিক্ষার্থী পাওয়া যায়নি।
      </p>
    );
  }

  return (
    <div className="doc-id-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-3 print:gap-2.5">
      {students.map((student) => (
        <PremiumIdCard
          key={student.id}
          student={student}
          school={school}
          classes={classes}
          scale={scale}
          attendanceRecords={attendanceRecords}
          qr={qrDataUrls[student.id]}
        />
      ))}
    </div>
  );
}
