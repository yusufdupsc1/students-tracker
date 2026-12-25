import { CLASS_NAMES } from "../../lib/classes";
import { toBn } from "../../lib/numerals";
import type { School, Student } from "../../types";
import { AppLogoMark, StudentAvatar } from "../atoms";

export interface StudentIdCardSheetProps {
  readonly students: readonly Student[];
  readonly school?: School | undefined;
  readonly qrDataUrls: Record<string, string>;
}

function IdCardVisual({
  student,
  school,
  qr,
}: {
  readonly student: Student;
  readonly school?: School | undefined;
  readonly qr?: string | undefined;
}) {
  const schoolName = school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";
  const location = [school?.upazila, school?.district]
    .filter(Boolean)
    .join(", ");
  const year = school?.academicYear || String(new Date().getFullYear());
  const phone = student.guardianPhone || student.phone || "—";

  return (
    <article className="relative rounded-2xl overflow-hidden border-2 border-bd-green-800/80 bg-white text-slate-900 shadow-sm flex flex-col justify-between break-inside-avoid">
      {/* Top Emerald-Gold Header */}
      <div className="bg-gradient-to-r from-bd-green-900 via-bd-green-800 to-emerald-800 text-white px-3 py-2.5 border-b-2 border-amber-400">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-white/95 p-0.5 flex items-center justify-center shrink-0">
            <AppLogoMark className="w-6 h-6" />
          </div>
          <div className="min-w-0 leading-tight">
            <h3 className="font-heading font-extrabold text-xs truncate">
              {schoolName}
            </h3>
            <p className="text-micro text-emerald-100 truncate">
              {location || "প্রাথমিক শিক্ষা অধিদপ্তর"} • {toBn(year)}
            </p>
          </div>
        </div>
      </div>

      {/* Title Strip */}
      <div className="bg-amber-50 border-b border-amber-200/80 text-center py-0.5">
        <span className="text-micro font-heading font-extrabold tracking-wide text-bd-green-900">
          শিক্ষার্থী পরিচয়পত্র (STUDENT ID)
        </span>
      </div>

      {/* Portrait & Identity */}
      <div className="p-3 flex flex-col items-center text-center gap-2">
        <StudentAvatar
          name={student.name}
          photoUrl={student.photoUrl}
          size="lg"
          shape="rounded"
          className="border-2 border-bd-green-800 ring-2 ring-amber-300/80 shadow-xs"
        />
        <div className="min-w-0 w-full">
          <h4 className="font-heading font-extrabold text-sm text-bd-green-950 truncate">
            {student.name}
          </h4>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-1 text-micro font-bold">
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-bd-green-900">
              {CLASS_NAMES[student.classId] ?? `শ্রেণি ${student.classId}`}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 tabular-nums">
              রোল: {toBn(student.roll)}
            </span>
            {student.bloodGroup && (
              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                {student.bloodGroup}
              </span>
            )}
          </div>
        </div>

        {/* Details + QR Row */}
        <div className="w-full mt-1 pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-left">
          <div className="min-w-0 space-y-0.5 text-micro text-slate-700 leading-snug">
            <p className="truncate">
              <span className="font-semibold text-slate-500">অভিভাবক:</span>{" "}
              <b className="text-slate-900">{student.guardian || "—"}</b>
            </p>
            <p className="truncate tabular-nums">
              <span className="font-semibold text-slate-500">জরুরি ফোন:</span>{" "}
              <b className="text-slate-900">{phone}</b>
            </p>
            {student.village && (
              <p className="truncate">
                <span className="font-semibold text-slate-500">গ্রাম:</span>{" "}
                {student.village}
              </p>
            )}
          </div>
          {qr ? (
            <img
              src={qr}
              alt={`${student.name} QR`}
              className="w-14 h-14 shrink-0 rounded-md border border-slate-200 p-0.5 bg-white"
            />
          ) : (
            <div className="w-14 h-14 shrink-0 rounded-md bg-slate-100 animate-pulse" />
          )}
        </div>
      </div>

      {/* Bottom Signature Bar */}
      <div className="px-3 py-1.5 bg-emerald-50/70 border-t border-emerald-200/80 flex items-center justify-between text-micro text-slate-600">
        <span>আইডি: {student.id}</span>
        <span className="font-semibold text-bd-green-900 border-t border-slate-400 pt-0.5">
          প্রধান শিক্ষক
        </span>
      </div>
    </article>
  );
}

/**
 * Professional printable Student ID Card sheet (responsive screen grid + A4 3x3 print grid).
 */
export function StudentIdCardSheet({
  students,
  school,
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-3 print:gap-3">
      {students.map((student) => (
        <IdCardVisual
          key={student.id}
          student={student}
          school={school}
          qr={qrDataUrls[student.id]}
        />
      ))}
    </div>
  );
}
