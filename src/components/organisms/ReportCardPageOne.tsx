import type { AnnualSummary } from "../../lib/calculations";
import { toBn } from "../../lib/numerals";
import {
  promotionShortBn,
  resultShortBn,
  type FlnPhaseAverages,
  type SubjectMarkRow,
} from "../../lib/reportCard";
import type {
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../../types";
import { ReportFlnProgressGrid } from "../molecules/ReportFlnProgressGrid";
import { ReportGradeLegend } from "../molecules/ReportGradeLegend";
import { ReportMarksTable } from "../molecules/ReportMarksTable";
import { SignatureFooter } from "../molecules/SignatureFooter";
import { ReportCoScholasticGrid } from "./ReportCoScholasticGrid";
import { ReportStudentHeader } from "./ReportStudentHeader";

export interface ReportCardPageOneProps {
  readonly school: School;
  readonly student: Student;
  readonly classConfig: ClassConfig;
  readonly scale: GradingScaleRow[];
  readonly activeTerm: "term1" | "term2" | "term3" | "annual";
  readonly rank: number | undefined;
  readonly attendancePct: number | null;
  readonly presentDays: number;
  readonly totalDays: number;
  readonly grade: string;
  readonly gpa: number;
  readonly total: number;
  readonly totalFull: number;
  readonly avg: number;
  readonly result: string;
  readonly autoRemark: string;
  readonly rows: readonly SubjectMarkRow[];
  readonly annualSummary: AnnualSummary;
  readonly annualTotalObtained: number | null;
  readonly flnPhaseAvgs: FlnPhaseAverages;
}

/**
 * Front A4 printable face organism for the two-page Bangladesh primary academic report card.
 */
export function ReportCardPageOne({
  school,
  student,
  classConfig,
  scale,
  activeTerm,
  rank,
  attendancePct,
  presentDays,
  totalDays,
  grade,
  gpa,
  total,
  totalFull,
  avg,
  result,
  autoRemark,
  rows,
  annualSummary,
  annualTotalObtained,
  flnPhaseAvgs,
}: ReportCardPageOneProps) {
  const hasAnyAnnualTerm = annualSummary.termsCompleted > 0;

  return (
    <div className="report-page page-front p-4 sm:p-6 bg-white border-2 border-bd-green-900/80 ring-1 ring-amber-400/40 rounded-xl shadow-soft-lg print:p-0 print:rounded-none print:ring-0 print:max-w-none print:w-full print:shadow-none">
      <ReportStudentHeader
        school={school}
        student={student}
        classConfig={classConfig}
        activeTerm={activeTerm}
        rank={rank}
        attendancePct={attendancePct}
        presentDays={presentDays}
        totalDays={totalDays}
        grade={grade}
        gpa={gpa}
        result={result}
      />

      <div className="rc-body-pad print:px-2.5 print:pb-1.5">
        <ReportMarksTable rows={rows} classId={classConfig.id} />

        {/* Single-Bar Sovereign Summary Strip */}
        <div className="rc-summary-strip mt-2 rounded-lg border border-bd-green-800/35 bg-gradient-to-r from-emerald-50/90 via-amber-50/40 to-emerald-50/90 px-3 py-1.5 text-center text-xs sm:text-sm font-bold text-gray-900 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 tabular-nums">
          <span>
            মোট নম্বর:{" "}
            <b className="text-bd-green-950">
              {toBn(total)}/{toBn(totalFull)}
            </b>
          </span>
          <span className="text-bd-green-700/45">|</span>
          <span>
            গড় শতকরা:{" "}
            <b className="text-bd-green-950">{toBn(avg.toFixed(2))}%</b>
          </span>
          <span className="text-bd-green-700/45">|</span>
          <span>
            সামগ্রিক জিপিএ:{" "}
            <b className="text-bd-green-950">{toBn(gpa.toFixed(2))}</b>
          </span>
          <span className="text-bd-green-700/45">|</span>
          <span>
            গ্রেড:{" "}
            <b
              className={
                grade === "F" ? "text-bd-red-700" : "text-bd-green-950"
              }
            >
              {grade}
            </b>
          </span>
          <span className="text-bd-green-700/45">|</span>
          <span>
            ফলাফল:{" "}
            <b
              className={
                result === "Pass" ? "text-bd-green-800" : "text-bd-red-700"
              }
            >
              {resultShortBn(result)}
            </b>
          </span>
          <span className="text-bd-green-700/45">|</span>
          <span>
            পদোন্নতি:{" "}
            <b className="text-bd-green-950">{promotionShortBn(result)}</b>
          </span>
        </div>

        {/* Annual Average Evaluation Table (Dynamic across Term 1, Term 2, Term 3) */}
        <div className="rc-annual-table mt-2.5 rounded-lg border border-bd-green-800/45 overflow-x-auto print:overflow-visible bg-white shadow-2xs print:shadow-none">
          <div className="rc-annual-title bg-gradient-to-r from-bd-green-950 via-bd-green-900 to-bd-green-800 text-white px-3 py-1 border-b border-amber-400/60 text-center text-xs sm:text-sm font-heading font-bold">
            বার্ষিক গড় মূল্যায়ন ও ফলাফল হিসাব (Annual Average)
          </div>
          <table className="w-full min-w-[540px] print:min-w-0 border-collapse text-center text-xs sm:text-sm">
            <thead>
              <tr className="bg-emerald-50/90 text-bd-green-950 border-b border-bd-green-700/40 font-heading font-extrabold">
                <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                  ১ম প্রান্তিক
                </th>
                <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                  ২য় প্রান্তিক
                </th>
                <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                  ৩য় প্রান্তিক
                </th>
                <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                  বার্ষিক মোট
                </th>
                <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                  বার্ষিক গড় (%)
                </th>
                <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                  বার্ষিক জিপিএ
                </th>
                <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                  চূড়ান্ত গ্রেড
                </th>
                <th className="px-1.5 py-1">পদোন্নতি / ফলাফল</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white font-bold text-gray-900 tabular-nums">
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                  {annualSummary.term1Pct != null
                    ? `${toBn(annualSummary.term1Pct.toFixed(1))}%`
                    : "—"}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                  {annualSummary.term2Pct != null
                    ? `${toBn(annualSummary.term2Pct.toFixed(1))}%`
                    : "—"}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                  {annualSummary.term3Pct != null
                    ? `${toBn(annualSummary.term3Pct.toFixed(1))}%`
                    : "—"}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                  {annualTotalObtained != null
                    ? `${toBn(annualTotalObtained)}/${toBn(totalFull)}`
                    : "—"}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                  {hasAnyAnnualTerm
                    ? `${toBn(annualSummary.weightedAvgPct.toFixed(2))}%`
                    : "—"}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                  {hasAnyAnnualTerm ? toBn(annualSummary.gpa.toFixed(2)) : "—"}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                  {hasAnyAnnualTerm ? annualSummary.grade : "—"}
                </td>
                <td className="px-1.5 py-1.5">
                  {hasAnyAnnualTerm
                    ? promotionShortBn(annualSummary.result)
                    : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <ReportFlnProgressGrid flnPhaseAvgs={flnPhaseAvgs} />

        <ReportCoScholasticGrid />

        <ReportGradeLegend scale={scale} />

        <div className="rc-remark mt-2 text-xs sm:text-sm font-semibold pt-1">
          <b className="text-gray-900">শিক্ষকের মূল্যায়ন ও পর্যবেক্ষণ:</b>{" "}
          <span className="text-bd-green-950 font-bold">{autoRemark}</span>
        </div>

        <SignatureFooter
          classTeacherName={school.classTeacherName}
          headTeacherName={school.headTeacherName || school.principalName}
        />
      </div>
    </div>
  );
}
