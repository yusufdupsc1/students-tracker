import { useState } from "react";
import { CLASS_NAMES } from "../../lib/classes";
import { toBn } from "../../lib/numerals";
import type { School, Student } from "../../types";
import { AppLogoMark, StudentAvatar } from "../atoms";

export interface TransferCertificateProps {
  readonly student: Student;
  readonly school?: School | undefined;
}

/**
 * Official Bangladesh Government Primary School A4 printable Transfer Certificate (ছাড়পত্র / TC).
 */
export function TransferCertificate({
  student,
  school,
}: TransferCertificateProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const className = CLASS_NAMES[student.classId] ?? `শ্রেণি ${student.classId}`;
  const nextClassName = CLASS_NAMES[student.classId + 1] ?? "ষষ্ঠ (মাধ্যমিক স্তর)";

  const [tcNo, setTcNo] = useState(
    `TC-${new Date().getFullYear()}-${student.classId}${String(student.roll).padStart(2, "0")}`,
  );
  const [leavingDate, setLeavingDate] = useState(todayIso);
  const [reason, setReason] = useState("অভিভাবকের ইচ্ছায় / বাসস্থান পরিবর্তন");
  const [conduct, setConduct] = useState("উত্তম");
  const [promotedTo, setPromotedTo] = useState(nextClassName);

  const schoolName = school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";
  const addressLine = [
    school?.village ? `গ্রাম: ${school.village}` : null,
    school?.postOffice ? `ডাকঘর: ${school.postOffice}` : null,
    school?.upazila ? `উপজেলা: ${school.upazila}` : null,
    school?.district ? `জেলা: ${school.district}` : null,
  ]
    .filter(Boolean)
    .join(" • ");
  const year = school?.academicYear || String(new Date().getFullYear());
  const headTeacher = school?.headTeacherName || school?.principalName || "";

  const rows: readonly [string, string][] = [
    ["১. শিক্ষার্থীর পূর্ণ নাম", student.name],
    ["২. পিতা / অভিভাবকের নাম", student.guardian || "—"],
    ["৩. গ্রাম / স্থায়ী ঠিকানা", student.village || student.address || "—"],
    [
      "৪. জন্ম তারিখ (ভর্তি রেজিস্টার অনুযায়ী)",
      student.dob ? toBn(student.dob) : "—",
    ],
    [
      "৫. অধ্যয়নরত শ্রেণি ও রোল নম্বর",
      `${className} শ্রেণি • রোল: ${toBn(student.roll)}${student.section ? ` (শাখা: ${student.section})` : ""}`,
    ],
    ["৬. শিক্ষাবর্ষ", toBn(year)],
    ["৭. বিদ্যালয় ত্যাগের তারিখ", toBn(leavingDate)],
    ["৮. বিদ্যালয় ত্যাগের কারণ", reason],
    ["৯. আচরণ ও চরিত্র", conduct],
    ["১০. পরবর্তী শ্রেণিতে ভর্তির যোগ্যতা", `${promotedTo} শ্রেণিতে ভর্তির যোগ্য`],
  ];

  return (
    <div className="space-y-4">
      {/* Editable fields (hidden on print) */}
      <div className="no-print rounded-xl border border-border bg-surface-raised p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <label className="block">
          <span className="font-bold text-text-secondary">ছাড়পত্র নং (TC)</span>
          <input
            value={tcNo}
            onChange={(e) => setTcNo(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
        <label className="block">
          <span className="font-bold text-text-secondary">ত্যাগের তারিখ</span>
          <input
            type="date"
            value={leavingDate}
            onChange={(e) => setLeavingDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
        <label className="block">
          <span className="font-bold text-text-secondary">পরবর্তী শ্রেণি</span>
          <input
            value={promotedTo}
            onChange={(e) => setPromotedTo(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
        <label className="block">
          <span className="font-bold text-text-secondary">ত্যাগের কারণ</span>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
        <label className="block">
          <span className="font-bold text-text-secondary">আচরণ ও চরিত্র</span>
          <input
            value={conduct}
            onChange={(e) => setConduct(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
      </div>

      {/* Printable Official Transfer Certificate */}
      <article className="mx-auto max-w-3xl bg-white text-slate-900 p-6 sm:p-10 rounded-2xl print:rounded-none border-4 border-double border-bd-green-800 shadow-md print:shadow-none">
        <div className="border border-amber-500/70 rounded-xl print:rounded-none p-5 sm:p-8 space-y-5">
          {/* Header */}
          <header className="text-center space-y-1 border-b-2 border-bd-green-800/30 pb-4">
            <div className="flex justify-center mb-1.5">
              <AppLogoMark className="w-14 h-14" />
            </div>
            <p className="text-xs font-bold text-bd-green-800">
              গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
            </p>
            <h2 className="text-xl sm:text-2xl font-heading font-extrabold text-bd-green-950">
              {schoolName}
            </h2>
            {addressLine && (
              <p className="text-xs sm:text-sm text-slate-700 font-medium">
                {addressLine}
              </p>
            )}
          </header>

          {/* Serial, Title & Passport Photo */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="text-xs sm:text-sm font-semibold text-slate-700 space-y-1">
              <p>ছাড়পত্র নং: {tcNo}</p>
              <p>ইস্যুর তারিখ: {toBn(leavingDate)}</p>
            </div>
            <div className="mx-auto sm:mx-0 text-center">
              <span className="inline-block px-5 py-1.5 rounded-full bg-bd-green-900 text-amber-200 font-heading font-extrabold text-sm sm:text-base border-2 border-amber-400">
                বিদ্যালয় ত্যাগের সনদপত্র (ছাড়পত্র / TC)
              </span>
            </div>
            <StudentAvatar
              name={student.name}
              photoUrl={student.photoUrl}
              size="passport"
              shape="passport"
              className="border-2 border-bd-green-800 shadow-xs"
            />
          </div>

          {/* Particulars Table */}
          <div className="overflow-hidden rounded-lg border border-bd-green-800/35">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <tbody className="divide-y divide-slate-200">
                {rows.map(([label, val]) => (
                  <tr key={label} className="even:bg-emerald-50/35">
                    <td className="px-3.5 py-2 font-bold text-slate-700 w-5/12 border-r border-slate-200">
                      {label}
                    </td>
                    <td className="px-3.5 py-2 font-semibold text-slate-950">
                      {val}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            অত্র বিদ্যালয়ের সকল পাওনা পরিশোধ সাপেক্ষে তাকে এই ছাড়পত্র (Transfer
            Certificate) প্রদান করা হলো। আমি তার উজ্জ্বল ভবিষ্যৎ কামনা করি।
          </p>

          {/* Seal & Signature Footer */}
          <footer className="pt-10 flex items-end justify-between gap-6 text-xs sm:text-sm">
            <div className="w-24 h-24 rounded-full border-2 border-dashed border-slate-400 flex items-center justify-center text-micro text-slate-500 font-semibold text-center">
              বিদ্যালয়ের সীল
            </div>
            <div className="text-center space-y-1 min-w-[180px]">
              <div className="border-t-2 border-slate-800 pt-1.5 font-heading font-bold text-slate-900">
                প্রধান শিক্ষক
              </div>
              {headTeacher && (
                <p className="text-xs font-semibold text-slate-700">
                  {headTeacher}
                </p>
              )}
              <p className="text-xs text-slate-600">{schoolName}</p>
            </div>
          </footer>
        </div>
      </article>
    </div>
  );
}
