import { useState } from "react";
import {
  getNextDocumentSerial,
  recordIssuedDocument,
} from "../../lib/issuedDocuments";
import { formatBdDate, toBn } from "../../lib/numerals";
import { resolveStudentDocumentContext } from "../../lib/studentDocuments";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../../types";
import { CheckIcon } from "../atoms";
import { OfficialCertFrame } from "../molecules/OfficialCertFrame";

export interface TransferCertificateProps {
  readonly student: Student;
  readonly school?: School | undefined;
  readonly classes?: readonly ClassConfig[] | undefined;
  readonly scale?: readonly GradingScaleRow[] | undefined;
  readonly attendanceRecords?: readonly AttendanceRecord[] | undefined;
  readonly onIssued?: (() => void) | undefined;
}

/**
 * Premium official A4 printable Transfer Certificate (ছাড়পত্র / TC) with 100% dynamic data.
 */
export function TransferCertificate({
  student,
  school,
  classes,
  scale,
  attendanceRecords,
  onIssued,
}: TransferCertificateProps) {
  const ctx = resolveStudentDocumentContext({
    student,
    school,
    classes,
    scale,
    attendanceRecords,
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultEligibility =
    ctx.academicResult === "Pass"
      ? `${ctx.nextClassName} শ্রেণিতে ভর্তির যোগ্য`
      : `${ctx.className} শ্রেণিতে অধ্যয়নযোগ্য`;

  const [tcNo, setTcNo] = useState(() =>
    getNextDocumentSerial(
      "tc",
      ctx.academicYear,
      student.classId,
      student.roll,
    ),
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [leavingDate, setLeavingDate] = useState(todayIso);
  const [reason, setReason] = useState("অভিভাবকের ইচ্ছায় / বাসস্থান পরিবর্তন");
  const [conduct, setConduct] = useState("উত্তম ও সন্তোষজনক");
  const [eligibility, setEligibility] = useState(defaultEligibility);

  const rows: readonly [string, string][] = [
    [
      "১. শিক্ষার্থীর পূর্ণ নাম ও আইডি",
      `${student.name} (আইডি: ${ctx.studentDisplayId})`,
    ],
    ["২. পিতা / অভিভাবকের নাম", student.guardian || "—"],
    [
      "৩. স্থায়ী ঠিকানা ও ফোন",
      `${ctx.fullAddress} • ${toBn(ctx.guardianPhone)}`,
    ],
    [
      "৪. জন্ম তারিখ ও ধর্ম",
      `${student.dob ? formatBdDate(student.dob) : "—"} • ধর্ম: ${ctx.religionBn}`,
    ],
    [
      "৫. অধ্যয়নরত শ্রেণি, রোল ও শাখা",
      `${ctx.className} শ্রেণি • রোল: ${toBn(student.roll)}${student.section ? ` • শাখা: ${student.section}` : ""}`,
    ],
    [
      "৬. শিক্ষাবর্ষ ও উপস্থিতির হার",
      `শিক্ষাবর্ষ ${toBn(ctx.session)} • উপস্থিতি: ${ctx.attendancePct != null ? `${toBn(ctx.attendancePct)}%` : "নিয়মিত"}`,
    ],
    [
      "৭. সর্বশেষ মূল্যায়ন ও ফলাফল",
      ctx.academicGrade && ctx.academicGpa != null
        ? `${ctx.academicResultBn} — গ্রেড ${ctx.academicGrade} (GPA ${toBn(ctx.academicGpa.toFixed(2))})`
        : ctx.academicResultBn,
    ],
    ["৮. বিদ্যালয় ত্যাগের তারিখ", formatBdDate(leavingDate)],
    ["৯. বিদ্যালয় ত্যাগের কারণ", reason],
    ["১০. আচরণ ও চরিত্র", conduct],
    ["১১. পরবর্তী শ্রেণিতে ভর্তির যোগ্যতা", eligibility],
  ];

  return (
    <div className="space-y-4">
      {/* Editable Controls + Register Save (hidden on print) */}
      <div className="no-print rounded-xl border border-border bg-surface-raised p-3.5 space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="block min-w-0">
            <span className="font-bold text-text-secondary">
              ছাড়পত্র নং (TC)
            </span>
            <input
              value={tcNo}
              onChange={(e) => setTcNo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
          <label className="block min-w-0">
            <span className="font-bold text-text-secondary">ত্যাগের তারিখ</span>
            <input
              type="date"
              value={leavingDate}
              onChange={(e) => setLeavingDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
          <label className="block min-w-0">
            <span className="font-bold text-text-secondary">ভর্তির যোগ্যতা</span>
            <input
              value={eligibility}
              onChange={(e) => setEligibility(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
          <label className="block min-w-0 sm:col-span-2 lg:col-span-2">
            <span className="font-bold text-text-secondary">ত্যাগের কারণ</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
          <label className="block min-w-0">
            <span className="font-bold text-text-secondary">আচরণ ও চরিত্র</span>
            <input
              value={conduct}
              onChange={(e) => setConduct(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          <span className="text-micro font-semibold text-text-secondary">
            {savedNotice
              ? "✓ ছাড়পত্র রেজিস্টারে সংরক্ষিত হয়েছে"
              : "প্রিন্টের আগে রেজিস্টারে সংরক্ষণ করলে ATEO অডিট রেকর্ড থাকবে।"}
          </span>
          <button
            type="button"
            onClick={() => {
              recordIssuedDocument({
                type: "tc",
                serialNo: tcNo.trim() || "TC",
                studentId: student.id,
                studentName: student.name,
                classId: student.classId,
                className: ctx.className,
                roll: student.roll,
                issueDate: leavingDate,
                summary: `${reason} • ${eligibility}`,
              });
              setSavedNotice(true);
              onIssued?.();
              window.print();
            }}
            className="px-3.5 py-2 rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white font-heading font-bold text-xs shadow-xs"
          >
            রেজিস্টারে সংরক্ষণ ও প্রিন্ট
          </button>
        </div>
      </div>

      <OfficialCertFrame
        ctx={ctx}
        studentName={student.name}
        studentPhotoUrl={student.photoUrl}
        badgeTitle="বিদ্যালয় ত্যাগের সনদপত্র (ছাড়পত্র)"
        badgeSubtitle="Official Transfer Certificate (TC)"
        serialLabel="ছাড়পত্র নং"
        serialValue={tcNo}
        dateLabel="ইস্যুর তারিখ"
        dateValue={leavingDate}
      >
        {/* Structured Official TC Table */}
        <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
          <table className="w-full text-xs sm:text-sm print:text-xs border-collapse table-fixed">
            <tbody className="divide-y divide-emerald-200">
              {rows.map(([label, val]) => (
                <tr key={label} className="odd:bg-white even:bg-emerald-50">
                  <td className="px-3 py-1.5 sm:px-3.5 sm:py-2 print:px-3 print:py-1 font-bold text-bd-green-950 w-5/12 border-r border-emerald-200 break-words align-top">
                    {label}
                  </td>
                  <td className="px-3 py-1.5 sm:px-3.5 sm:py-2 print:px-3 print:py-1 font-semibold text-slate-900 break-words tabular-nums align-top">
                    {val}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-3.5 print:mt-2 flex items-start gap-2 text-xs sm:text-sm print:text-xs text-slate-800 leading-relaxed print:leading-snug bg-amber-50 border border-amber-200 border-l-4 border-l-amber-500 rounded-lg px-3.5 py-2.5 print:px-3 print:py-1.5">
          <CheckIcon size={15} className="shrink-0 text-bd-green-800 mt-0.5" />
          <span>
            অত্র বিদ্যালয়ের সকল পাওনা ও পাঠ্যপুস্তক সংক্রান্ত হিসাব নিষ্পত্তি সাপেক্ষে
            তাকে এই ছাড়পত্র (Transfer Certificate) প্রদান করা হলো। আমি তার উজ্জ্বল
            ভবিষ্যৎ কামনা করি।
          </span>
        </p>
      </OfficialCertFrame>
    </div>
  );
}
