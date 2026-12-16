import type { School, Student } from "../../types";
import { toBn } from "../../lib/numerals";

export type RemedialActionTag =
  | "extra_class"
  | "guardian_meet"
  | "home_visit"
  | "reading_drill"
  | "math_drill"
  | "peer_tutor";

export type RemedialStatus = "planned" | "ongoing" | "improved";

export interface RemedialEntry {
  actions: RemedialActionTag[];
  status: RemedialStatus;
  note: string;
  updatedAt: string;
}

export interface WeakStudentRow {
  student: Student;
  className: string;
  avg: number | null;
  failedSubjects: string[];
  attendancePct: number | null;
  mtrGaps: string[];
  riskLevel: "high" | "medium";
  reasons: string[];
}

export const REMEDIAL_ACTION_OPTIONS: {
  id: RemedialActionTag;
  label: string;
  shortLabel: string;
}[] = [
  { id: "extra_class", label: "অতিরিক্ত পাঠদান", shortLabel: "অতিরিক্ত পাঠদান" },
  {
    id: "guardian_meet",
    label: "অভিভাবক সাক্ষাৎ",
    shortLabel: "অভিভাবক সাক্ষাৎ",
  },
  { id: "home_visit", label: "হোম ভিজিট", shortLabel: "হোম ভিজিট" },
  {
    id: "reading_drill",
    label: "সাবলীল পঠন অনুশীলন",
    shortLabel: "পঠন অনুশীলন",
  },
  { id: "math_drill", label: "গণিত অনুশীলন", shortLabel: "গণিত অনুশীলন" },
  { id: "peer_tutor", label: "সহপাঠী সহায়তা", shortLabel: "সহপাঠী সহায়তা" },
];

export const REMEDIAL_STATUS_OPTIONS: {
  id: RemedialStatus;
  label: string;
}[] = [
  { id: "planned", label: "পরিকল্পিত" },
  { id: "ongoing", label: "চলমান" },
  { id: "improved", label: "উন্নতি হয়েছে" },
];

const ACTION_LABEL_MAP = new Map(
  REMEDIAL_ACTION_OPTIONS.map((o) => [o.id, o.shortLabel]),
);
const STATUS_LABEL_MAP = new Map(
  REMEDIAL_STATUS_OPTIONS.map((o) => [o.id, o.label]),
);

const ROWS_PER_PAGE = 15;

export interface RemedialRegisterSheetProps {
  school: School | undefined;
  rows: WeakStudentRow[];
  entries: Record<string, RemedialEntry>;
  termLabel: string;
  classScopeLabel: string;
  printedDateBn: string;
}

export function RemedialRegisterSheet({
  school,
  rows,
  entries,
  termLabel,
  classScopeLabel,
  printedDateBn,
}: RemedialRegisterSheetProps) {
  const schoolName = school?.name || "সরকারি প্রাথমিক বিদ্যালয়";
  const schoolLocation = [school?.upazila, school?.district]
    .filter(Boolean)
    .join(", ");
  const academicYear = school?.academicYear || String(new Date().getFullYear());
  const logoSrc = school?.logoUrl || "/dpe-logo.svg";

  const highRiskCount = rows.filter((r) => r.riskLevel === "high").length;
  const plannedCount = rows.filter(
    (r) => (entries[r.student.id]?.actions.length ?? 0) > 0,
  ).length;
  const improvedCount = rows.filter(
    (r) => entries[r.student.id]?.status === "improved",
  ).length;

  const pages: WeakStudentRow[][] = [];
  if (rows.length === 0) {
    pages.push([]);
  } else {
    for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) {
      pages.push(rows.slice(i, i + ROWS_PER_PAGE));
    }
  }

  return (
    <div className="space-y-4 print:space-y-0">
      {pages.map((pageRows, pageIdx) => {
        const isFirst = pageIdx === 0;
        const isLast = pageIdx === pages.length - 1;
        const startSerial = pageIdx * ROWS_PER_PAGE;

        return (
          <div
            key={pageIdx}
            className={`doc-cert-sheet w-full overflow-hidden print:overflow-visible bg-white text-slate-900 border-2 border-bd-green-800 rounded-xl print:rounded-none shadow-md print:shadow-none mx-auto max-w-4xl print:max-w-none p-3.5 sm:p-6 print:p-4 flex flex-col justify-between ${
              pageIdx > 0 ? "print:break-before-page" : ""
            }`}
          >
            <div>
              {/* Official Header */}
              <div className="border-b-2 border-bd-green-800 pb-3 mb-3 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto">
                  <img
                    src={logoSrc}
                    alt="বিদ্যালয় লোগো"
                    className="w-11 h-11 sm:w-12 sm:h-12 object-contain shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-amber-950 leading-snug break-words">
                      গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
                    </p>
                    <h2 className="text-base sm:text-lg font-extrabold text-bd-green-950 leading-snug break-words">
                      {schoolName}
                    </h2>
                    {schoolLocation && (
                      <p className="text-xs text-slate-600 break-words">
                        {schoolLocation}
                      </p>
                    )}
                  </div>
                </div>
                <div className="w-full sm:w-auto text-left sm:text-right print:text-right shrink-0 text-xs text-slate-700 leading-snug space-y-0.5">
                  <div className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-50 border border-bd-green-800 font-bold text-bd-green-950">
                    নিরাময়মূলক পাঠদান রেজিস্টার
                  </div>
                  <p>
                    শিক্ষাবর্ষ: <strong>{toBn(academicYear)}</strong> •{" "}
                    {termLabel}
                  </p>
                  <p>
                    শ্রেণি: <strong>{classScopeLabel}</strong> • তারিখ:{" "}
                    {printedDateBn}
                  </p>
                </div>
              </div>

              {/* KPI Strip (first page only) */}
              {isFirst && (
                <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-2 mb-3 text-center">
                  <div className="rounded-lg border border-bd-green-800/40 bg-slate-50 px-2 py-1.5">
                    <div className="text-xs font-semibold text-slate-600">
                      চিহ্নিত শিক্ষার্থী
                    </div>
                    <div className="text-base font-extrabold text-bd-green-950">
                      {toBn(rows.length)} জন
                    </div>
                  </div>
                  <div className="rounded-lg border border-bd-red-700/40 bg-slate-50 px-2 py-1.5">
                    <div className="text-xs font-semibold text-slate-600">
                      অতি-ঝুঁকিপূর্ণ
                    </div>
                    <div className="text-base font-extrabold text-bd-red-700">
                      {toBn(highRiskCount)} জন
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-700/40 bg-amber-50/50 px-2 py-1.5">
                    <div className="text-xs font-semibold text-amber-950">
                      পদক্ষেপ নির্ধারিত
                    </div>
                    <div className="text-base font-extrabold text-amber-950">
                      {toBn(plannedCount)} জন
                    </div>
                  </div>
                  <div className="rounded-lg border border-bd-green-800/40 bg-emerald-50 px-2 py-1.5">
                    <div className="text-xs font-semibold text-bd-green-950">
                      উন্নতি পরিলক্ষিত
                    </div>
                    <div className="text-base font-extrabold text-bd-green-950">
                      {toBn(improvedCount)} জন
                    </div>
                  </div>
                </div>
              )}

              {/* Register Table */}
              {pageRows.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center text-sm text-slate-600">
                  বর্তমান ফিল্টার অনুযায়ী কোনো দুর্বল বা ঝুঁকিপূর্ণ শিক্ষার্থী পাওয়া যায়নি।
                </div>
              ) : (
                <div className="w-full overflow-x-auto rounded-lg border border-slate-300 print:overflow-visible print:border-0">
                  <table className="w-full border-collapse text-xs leading-snug">
                    <thead>
                      <tr className="bg-emerald-50 text-bd-green-950">
                        <th className="border border-slate-400 px-1.5 py-1.5 text-center w-8">
                          ক্র.
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left w-24">
                          শ্রেণি ও রোল
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left w-36">
                          শিক্ষার্থী ও অভিভাবক
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left">
                          দুর্বলতার ধরন (স্বয়ংক্রিয়)
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left w-44">
                          নিরাময়মূলক পদক্ষেপ
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left w-32">
                          অগ্রগতি ও মন্তব্য
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((row, idx) => {
                        const entry = entries[row.student.id];
                        const actionLabels = (entry?.actions ?? [])
                          .map((a) => ACTION_LABEL_MAP.get(a))
                          .filter(Boolean);
                        const statusLabel = entry?.status
                          ? STATUS_LABEL_MAP.get(entry.status)
                          : "পরিকল্পিত";

                        return (
                          <tr
                            key={row.student.id}
                            className={
                              idx % 2 === 1 ? "bg-slate-50" : "bg-white"
                            }
                          >
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold text-slate-700">
                              {toBn(startSerial + idx + 1)}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5">
                              <div className="font-bold text-bd-green-950">
                                {row.className}
                              </div>
                              <div className="text-xs text-slate-600">
                                রোল: {toBn(row.student.roll)}
                              </div>
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5">
                              <div className="font-bold text-slate-900">
                                {row.student.name}
                              </div>
                              {row.student.guardian && (
                                <div className="text-xs text-slate-600">
                                  অভি: {row.student.guardian}
                                </div>
                              )}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5">
                              <span
                                className={`inline-block text-xs font-bold px-1.5 py-0.5 rounded mr-1 ${
                                  row.riskLevel === "high"
                                    ? "bg-amber-50 text-bd-red-700 border border-bd-red-700/40"
                                    : "bg-amber-50 text-amber-950 border border-amber-700/40"
                                }`}
                              >
                                {row.riskLevel === "high"
                                  ? "অতি-ঝুঁকি"
                                  : "নজরদারি"}
                              </span>
                              <span className="text-slate-700">
                                {row.reasons.join(" • ")}
                              </span>
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-slate-800">
                              {actionLabels.length > 0 ? (
                                actionLabels.join(", ")
                              ) : (
                                <span className="text-slate-400">
                                  নির্ধারিত হয়নি
                                </span>
                              )}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5">
                              <div className="font-semibold text-bd-green-950">
                                {statusLabel}
                              </div>
                              {entry?.note && (
                                <div className="text-xs text-slate-600 mt-0.5">
                                  {entry.note}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Official Signature Block (using div, never footer) */}
            <div className="mt-6 pt-3 border-t border-slate-300">
              {isLast ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-5 sm:gap-6 text-center text-xs text-slate-700 pt-4">
                  <div className="flex flex-col items-center justify-end">
                    <div className="h-9" />
                    <div className="w-full border-t border-slate-500 pt-1 font-semibold text-slate-800">
                      শ্রেণি শিক্ষক
                    </div>
                  </div>
                  <div className="flex flex-col items-center justify-end">
                    {school?.headTeacherSignatureUrl ? (
                      <img
                        src={school.headTeacherSignatureUrl}
                        alt="প্রধান শিক্ষকের স্বাক্ষর"
                        className="h-9 object-contain mb-0.5"
                      />
                    ) : (
                      <div className="h-9" />
                    )}
                    <div className="w-full border-t border-slate-500 pt-1 font-semibold text-slate-800">
                      প্রধান শিক্ষক
                    </div>
                  </div>
                  <div className="flex flex-col items-center justify-end">
                    <div className="h-9" />
                    <div className="w-full border-t border-slate-500 pt-1 font-semibold text-slate-800">
                      সহকারী উপজেলা শিক্ষা অফিসার (ATEO)
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="mt-3 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-1 text-xs text-slate-500">
                <span>
                  স্বয়ংক্রিয় বিশ্লেষণ: ফলাফল, উপস্থিতি (&lt;৮০%) এবং MTR দক্ষতা ঘাটতি
                </span>
                <span>
                  পৃষ্ঠা {toBn(pageIdx + 1)} / {toBn(pages.length)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
