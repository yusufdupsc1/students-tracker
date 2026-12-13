import type { AnnualSummary } from "../../lib/calculations";
import {
  promotionLabel,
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
  readonly examName: string;
  readonly isAnnual: boolean;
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
  readonly annualSummary: AnnualSummary | null;
  readonly flnPhaseAvgs: FlnPhaseAverages;
}

/**
 * Front A4 printable face organism for the two-page academic report card.
 */
export function ReportCardPageOne({
  school,
  student,
  classConfig,
  scale,
  examName,
  isAnnual,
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
  flnPhaseAvgs,
}: ReportCardPageOneProps) {
  return (
    <div className="report-page page-front p-4 sm:p-6 shadow-soft-lg print:p-2 print:rounded-none print:max-w-none print:w-full print:shadow-none">
      <div className="rc-top-strip h-1.5 w-full rounded-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 mb-2.5 print:mb-1 print:h-1" />

      <ReportStudentHeader
        school={school}
        student={student}
        classConfig={classConfig}
        examName={examName}
        isAnnual={isAnnual}
        rank={rank}
        attendancePct={attendancePct}
        presentDays={presentDays}
        totalDays={totalDays}
        grade={grade}
        gpa={gpa}
        annualSummary={annualSummary}
      />

      <ReportMarksTable rows={rows} />

      <div className="rc-summary-grid mt-3 grid grid-cols-2 lg:grid-cols-6 gap-2 text-center text-sm print:grid-cols-6">
        {[
          {
            label: "মোট নম্বর",
            val: `${total} / ${totalFull}`,
            cls: "text-bd-green-950 text-base",
          },
          {
            label: "গড় শতকরা",
            val: `${avg.toFixed(2)}%`,
            cls: "text-bd-green-950 text-base",
          },
          {
            label: "সামগ্রিক GPA",
            val: gpa.toFixed(2),
            cls: "text-bd-green-950 text-base",
          },
          { label: "গ্রেড", val: grade, cls: "text-bd-green-950 text-base" },
          {
            label: "ফলাফল",
            val: result,
            cls: `text-base ${result === "Pass" ? "text-bd-green-800" : "text-bd-red-700"}`,
          },
          {
            label: "পদোন্নতি",
            val: promotionLabel(result),
            cls: "text-bd-green-950 text-sm sm:text-base",
          },
        ].map((chip) => (
          <div
            key={chip.label}
            className="bg-bd-green-50/90 p-2 rounded-lg border border-bd-green-200"
          >
            <span className="text-slate-700 font-bold block text-xs sm:text-sm">
              {chip.label}
            </span>
            <b className={`font-extrabold ${chip.cls}`}>{chip.val}</b>
          </div>
        ))}
      </div>

      <ReportFlnProgressGrid flnPhaseAvgs={flnPhaseAvgs} />

      <ReportCoScholasticGrid />

      <ReportGradeLegend scale={scale} />

      <div className="rc-remark mt-2.5 text-xs sm:text-sm font-semibold border-t border-bd-green-200 pt-1.5">
        শিক্ষকের মূল্যায়ন ও পর্যবেক্ষণ:{" "}
        <b className="text-bd-green-950 font-extrabold">{autoRemark}</b>
      </div>

      <SignatureFooter
        classTeacherName={school.classTeacherName}
        headTeacherName={school.headTeacherName || school.principalName}
      />
    </div>
  );
}
