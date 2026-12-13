import type { SubjectMarkRow } from "../../lib/reportCard";

export interface ReportMarksTableProps {
  readonly rows: readonly SubjectMarkRow[];
}

/**
 * Pure presentation scholastic marks table molecule used on the front page of the report card.
 */
export function ReportMarksTable({ rows }: ReportMarksTableProps) {
  return (
    <div className="rc-marks mt-3">
      <div className="rc-marks-title text-sm sm:text-base font-heading font-extrabold text-bd-green-950 flex items-center gap-1.5 mb-1.5">
        <span className="text-bd-green-700">■</span>
        <span>SCHOLASTIC AREA / শিক্ষাক্রমিক বিষয়ভিত্তিক মূল্যায়ন</span>
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="শিক্ষাক্রমিক বিষয়ভিত্তিক মূল্যায়ন ফলাফল টেবিল"
        className="overflow-x-auto print:block print:overflow-visible rounded-lg border border-bd-green-300"
      >
        <table className="w-full min-w-[540px] print:min-w-0 border-collapse text-sm sm:text-base leading-6">
          <thead>
            <tr className="bg-gradient-to-r from-bd-green-900 to-bd-green-800 text-white">
              <th
                scope="col"
                className="border border-bd-green-700 px-3 py-2 text-left font-extrabold text-sm sm:text-base"
              >
                বিষয় (Subject)
              </th>
              <th
                scope="col"
                className="border border-bd-green-700 px-2 py-2 text-center font-extrabold text-sm w-16"
              >
                পূর্ণমান
              </th>
              <th
                scope="col"
                className="border border-bd-green-700 px-2 py-2 text-center font-extrabold text-sm w-16"
              >
                প্রাপ্ত
              </th>
              <th
                scope="col"
                className="border border-bd-green-700 px-2 py-2 text-center font-extrabold text-sm w-16"
              >
                %
              </th>
              <th
                scope="col"
                className="border border-bd-green-700 px-2 py-2 text-center font-extrabold text-sm w-16"
              >
                GPA
              </th>
              <th
                scope="col"
                className="border border-bd-green-700 px-2 py-2 text-center font-extrabold text-sm w-20"
              >
                গ্রেড
              </th>
              <th
                scope="col"
                className="border border-bd-green-700 px-2 py-2 text-center font-extrabold text-sm w-20"
              >
                স্ট্যাটাস
              </th>
              <th
                scope="col"
                className="border border-bd-green-700 px-3 py-2 text-left font-extrabold text-sm"
              >
                মন্তব্য
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.name}
                className="even:bg-bd-green-50/30 hover:bg-bd-green-50/50 transition-colors duration-150"
              >
                <td className="border border-bd-green-200 px-3 py-1.5 font-extrabold text-gray-900 text-sm sm:text-base">
                  {r.name}
                </td>
                <td className="border border-bd-green-200 px-2 py-1.5 text-center text-slate-700 font-bold text-sm sm:text-base">
                  {r.full}
                </td>
                <td className="border border-bd-green-200 px-2 py-1.5 text-center font-extrabold text-bd-green-950 text-sm sm:text-base">
                  {r.obtained}
                </td>
                <td className="border border-bd-green-200 px-2 py-1.5 text-center text-slate-800 font-bold text-sm sm:text-base">
                  {r.pct}
                </td>
                <td className="border border-bd-green-200 px-2 py-1.5 text-center font-extrabold text-gray-900 text-sm sm:text-base">
                  {r.gpa}
                </td>
                <td className="border border-bd-green-200 px-2 py-1.5 text-center font-extrabold text-bd-green-950 text-sm sm:text-base">
                  {r.grade}
                </td>
                <td className="border border-bd-green-200 px-2 py-1.5 text-center">
                  <span
                    className={`rc-marks-badge inline-flex items-center px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-extrabold border ${
                      r.status === "Pass"
                        ? "bg-bd-green-100 text-bd-green-900 border-bd-green-300"
                        : r.status === "Fail"
                          ? "bg-bd-red-100 text-bd-red-800 border-bd-red-300"
                          : "bg-amber-100 text-amber-950 border-amber-300"
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="border border-bd-green-200 px-3 py-1.5 text-slate-800 font-semibold text-sm">
                  {r.remark}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
