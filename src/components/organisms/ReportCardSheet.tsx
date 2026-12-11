import { useMemo } from "react";
import { computeStudentAttendanceRate } from "../../lib/attendance";
import {
  calculateAnnualSummary,
  calculateAverage,
  calculateResult,
  calculateSubjectAnnualMark,
  calculateTotal,
  getActiveSubjects,
  getStudentTermMarks,
  lookupGpaAndGrade,
} from "../../lib/calculations";
import { computeAllFlnPhaseAvgs, subjectRow } from "../../lib/reportCard";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  School,
  Student,
  TermKey,
} from "../../types";
import { ReportCardPageOne } from "./ReportCardPageOne";
import { ReportCardPageTwo } from "./ReportCardPageTwo";

export interface ReportCardSheetProps {
  readonly student: Student;
  readonly classConfig: ClassConfig;
  readonly scale: GradingScaleRow[];
  readonly school: School;
  readonly flnRecords: FLNPhaseRecord[];
  readonly attendanceRecords: AttendanceRecord[];
  readonly rank: number | undefined;
  readonly term: "term1" | "term2" | "term3" | "annual";
}

/**
 * Two-page A4 printable academic & FLN report card container organism.
 */
export function ReportCardSheet({
  student,
  classConfig,
  scale,
  school,
  flnRecords,
  attendanceRecords,
  rank,
  term,
}: ReportCardSheetProps) {
  const active = getActiveSubjects(classConfig);
  const isAnnual = term === "annual";
  const activeTermKey: TermKey = isAnnual ? "term3" : term;
  const termMarks = getStudentTermMarks(student, activeTermKey);

  const studentAttRecords = useMemo(
    () => attendanceRecords.filter((r) => r.studentId === student.id),
    [attendanceRecords, student.id],
  );
  const liveAtt = computeStudentAttendanceRate(student, studentAttRecords);

  const annualSummary = useMemo(
    () =>
      isAnnual
        ? calculateAnnualSummary(
            student,
            classConfig,
            scale,
            school.termWeights,
          )
        : null,
    [isAnnual, student, classConfig, scale, school.termWeights],
  );

  const totalFull = active.reduce((sum, s) => sum + s.fullMarks, 0);
  const total = isAnnual
    ? Math.round(((annualSummary?.weightedAvgPct ?? 0) / 100) * totalFull)
    : calculateTotal(student, classConfig, activeTermKey);
  const avg = isAnnual
    ? (annualSummary?.weightedAvgPct ?? 0)
    : calculateAverage(student, classConfig, activeTermKey);
  const gpa = isAnnual
    ? (annualSummary?.gpa ?? 0)
    : lookupGpaAndGrade(avg, scale).gpa;
  const grade = isAnnual
    ? (annualSummary?.grade ?? "F")
    : lookupGpaAndGrade(avg, scale).grade;
  const result = isAnnual
    ? (annualSummary?.result ?? "Pass")
    : calculateResult(student, classConfig, scale, activeTermKey);
  const autoRemark = lookupGpaAndGrade(avg, scale).remark;

  const examName =
    term === "annual"
      ? "বার্ষিক সমন্বিত মূল্যায়ন"
      : term === "term1"
        ? "১ম প্রান্তিক মূল্যায়ন"
        : term === "term2"
          ? "২য় প্রান্তিক মূল্যায়ন"
          : "৩য় প্রান্তিক মূল্যায়ন";

  const rows = active.map((s) => {
    const obtained = isAnnual
      ? calculateSubjectAnnualMark(student, s.name, school.termWeights)
      : (termMarks[s.name] ?? null);
    return subjectRow(s.name, s.fullMarks, obtained, scale);
  });

  const flnPhaseAvgs = useMemo(
    () => computeAllFlnPhaseAvgs(flnRecords, student),
    [flnRecords, student],
  );

  return (
    <div className="report-card report-card-two-page mx-auto max-w-[980px] rounded-xl overflow-hidden border-2 border-bd-green-800 bg-white text-gray-900 shadow-xl print:border-0 print:rounded-none print:shadow-none print:max-w-none">
      <ReportCardPageOne
        school={school}
        student={student}
        classConfig={classConfig}
        scale={scale}
        examName={examName}
        isAnnual={isAnnual}
        rank={rank}
        attendancePct={liveAtt.pct}
        presentDays={liveAtt.presentDays}
        totalDays={liveAtt.totalDays}
        grade={grade}
        gpa={gpa}
        total={total}
        totalFull={totalFull}
        avg={avg}
        result={result}
        autoRemark={autoRemark}
        rows={rows}
        annualSummary={annualSummary}
        flnPhaseAvgs={flnPhaseAvgs}
      />
      <ReportCardPageTwo
        school={school}
        student={student}
        classConfig={classConfig}
        flnRecords={flnRecords}
        attendancePct={liveAtt.pct}
      />
    </div>
  );
}
