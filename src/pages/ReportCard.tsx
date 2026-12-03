import { useState, useEffect, useMemo, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useSearchParams, Link } from "react-router-dom";
import { db } from "../db/schema";
import {
  DEFAULT_CLASSES,
  DEFAULT_GRADING_SCALE,
  DEFAULT_SCHOOL,
} from "../db/seed";
import { useDbFallbackTimeout } from "../hooks/useDbFallbackTimeout";
import { usePrintAction } from "../hooks/useInFlightAction";
import {
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  calculateMeritRank,
  calculateAnnualMeritRank,
  calculateAnnualSummary,
  calculateSubjectAnnualMark,
  getStudentTermMarks,
  generateAutoRemarks,
  generateWhatsAppMessage,
  passThreshold,
  getActiveSubjects,
} from "../lib/calculations";
import { useAuth } from "../contexts/AuthContext";
import { validateBdPhone } from "../lib/phone";
import { computeStudentAttendanceRate } from "../lib/attendance";
import { validateLogoDataUrl } from "../lib/sanitization";
import { reportError } from "../lib/errorReporter";
import { parseAppSearchParams } from "../lib/boundarySchemas";
import type {
  AttendanceRecord,
  Student,
  ClassConfig,
  GradingScaleRow,
  School,
  TermKey,
  FLNPhaseRecord,
} from "../types";
import { getFLSkills, type FLNSubject } from "../lib/flnSkills";
import {
  computeStudentPhaseSubjectAvg,
  findFLNRecord,
} from "../lib/flnAnalytics";
import { SCHOOL_ID } from "../lib/schoolScope";
import {
  TrophyIcon,
  AwardIcon,
  CheckIcon,
  PrinterIcon,
  WhatsAppIcon,
  CopyIcon,
  ProgressIcon,
  StarIcon,
  CloseIcon,
  SparklesIcon,
  AlertCircleIcon,
} from "../components/Icons";

const EMPTY_STUDENTS: Student[] = [];

function subjectRow(
  name: string,
  full: number,
  obtained: number | null,
  scale: GradingScaleRow[],
) {
  if (obtained == null) {
    return {
      name,
      full,
      obtained: "—",
      pct: "—",
      gpa: "—",
      grade: "—",
      status: "—",
      remark: "—",
    };
  }
  const pct = (obtained / full) * 100;
  const { gpa, grade, remark } = lookupGpaAndGrade(pct, scale);
  const status = pct < passThreshold(scale) ? "Fail" : "Pass";
  return {
    name,
    full,
    obtained: String(obtained),
    pct: pct.toFixed(2),
    gpa: gpa.toFixed(2),
    grade,
    status,
    remark,
  };
}

function promotionLabel(result: string) {
  if (result === "Pass") return "উত্তীর্ণ (Promoted)";
  if (result === "Fail") return "অনুত্তীর্ণ (Not Promoted)";
  return "মুলতুবি (Pending)";
}

/** Pre-flight check: returns students missing marks or FLN data for the batch. */
function incompleteStudents(
  students: Student[],
  classConfig: ClassConfig,
  term: "term1" | "term2" | "term3" | "annual",
  flnRecords: FLNPhaseRecord[],
): { id: string; name: string; roll: number; missing: string[] }[] {
  const active = getActiveSubjects(classConfig);
  const result: {
    id: string;
    name: string;
    roll: number;
    missing: string[];
  }[] = [];
  for (const s of students) {
    const missing: string[] = [];
    if (term === "annual") {
      for (const sub of active) {
        if (calculateSubjectAnnualMark(s, sub.name) == null) {
          missing.push(sub.name);
        }
      }
    } else {
      const termMarks = getStudentTermMarks(s, term);
      for (const sub of active) {
        if (termMarks[sub.name] == null) missing.push(sub.name);
      }
    }
    // Check FLN: each subject should have baseline/midline/endline scores
    for (const subject of ["bangla", "math", "english"] as const) {
      const skills = getFLSkills(subject);
      let hasAnyFlN = false;
      for (const phase of ["baseline", "midline", "endline"] as const) {
        const rec = flnRecords.find(
          (r) =>
            r.studentId === s.id && r.subject === subject && r.phase === phase,
        );
        if (rec && rec.scores) {
          for (const skill of skills) {
            if (rec.scores[skill.key] != null) hasAnyFlN = true;
          }
        }
      }
      if (!hasAnyFlN) missing.push(`${subject} FLN`);
    }
    if (missing.length > 0) {
      result.push({ id: s.id, name: s.name, roll: s.roll, missing });
    }
  }
  return result;
}

function AchievementBadge({ grade, gpa }: { grade: string; gpa: number }) {
  if (grade === "A+" || gpa >= 5) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-600 text-white font-heading font-bold text-[10.5px] shadow-xs border border-amber-300 print:bg-amber-100 print:text-amber-950 print:border print:border-amber-600">
        <TrophyIcon
          size={13}
          className="w-3.5 h-3.5 text-white print:text-amber-900 shrink-0"
        />
        <span className="print:text-amber-950">অসাধারণ (Top Performer)</span>
      </div>
    );
  }
  if (grade === "A" || gpa >= 4) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-600 text-white font-heading font-bold text-[10.5px] shadow-xs border border-blue-300 print:bg-blue-100 print:text-blue-950 print:border print:border-blue-600">
        <AwardIcon
          size={12}
          className="w-3 h-3 text-white print:text-blue-900 shrink-0"
        />
        <span className="print:text-blue-950">চমৎকার (Excellent)</span>
      </div>
    );
  }
  if (grade === "B" || gpa >= 3) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-heading font-bold text-[10.5px] shadow-xs border border-emerald-300 print:bg-emerald-100 print:text-emerald-950 print:border print:border-emerald-600">
        <CheckIcon
          size={12}
          className="w-3 h-3 text-white print:text-emerald-900 shrink-0"
        />
        <span className="print:text-emerald-950">ভালো (Good)</span>
      </div>
    );
  }
  if (grade === "C" || grade === "D" || gpa >= 1) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500 text-white font-heading font-bold text-[10.5px] shadow-xs border border-amber-300 print:bg-amber-100 print:text-amber-950 print:border print:border-amber-600">
        <span className="w-1.5 h-1.5 rounded-full bg-white print:bg-amber-800 shrink-0" />
        <span className="print:text-amber-950">সন্তোষজনক (Satisfactory)</span>
      </div>
    );
  }
  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-600 text-white font-heading font-bold text-[10.5px] shadow-xs border border-rose-300 print:bg-rose-100 print:text-rose-950 print:border print:border-rose-600">
      <span className="w-1.5 h-1.5 rounded-full bg-white print:bg-rose-800 shrink-0" />
      <span className="print:text-rose-950">উন্নতি প্রয়োজন (Needs Care)</span>
    </div>
  );
}

// 10 FLN Skills per subject — imported from shared lib/flnSkills.ts so
// keys stay identical to FLNRubricEntry (data integrity guarantee).

function getPhaseAvg(
  flnRecords: FLNPhaseRecord[],
  student: Student,
  subject: FLNSubject,
  phase: "baseline" | "midline" | "endline",
): number | null {
  return computeStudentPhaseSubjectAvg(flnRecords, student, subject, phase)
    .avgPct;
}

function ReportCardView({
  student,
  classConfig,
  scale,
  school,
  rank,
  term = "term1",
  flnRecords,
  attendanceRecords,
}: {
  student: Student;
  classConfig: ClassConfig;
  scale: GradingScaleRow[];
  school: School;
  rank?: number | undefined;
  term?: "term1" | "term2" | "term3" | "annual" | undefined;
  flnRecords: FLNPhaseRecord[];
  attendanceRecords: AttendanceRecord[];
}) {
  const active = getActiveSubjects(classConfig);
  const isAnnual = term === "annual";
  const activeTermKey: TermKey = isAnnual ? "term1" : term;
  const termMarks = getStudentTermMarks(student, activeTermKey);

  const annualSummary = useMemo(() => {
    if (!isAnnual) return null;
    return calculateAnnualSummary(
      student,
      classConfig,
      scale,
      school.termWeights,
    );
  }, [student, classConfig, scale, school, isAnnual]);

  const total = isAnnual
    ? Math.round(
        ((annualSummary?.weightedAvgPct ?? 0) / 100) *
          active.reduce((sum, s) => sum + s.fullMarks, 0),
      )
    : calculateTotal(student, classConfig, activeTermKey);

  const totalFull = active.reduce((sum, s) => sum + s.fullMarks, 0);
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

  const rows = active.map((s) => {
    const obtained = isAnnual
      ? calculateSubjectAnnualMark(student, s.name, school.termWeights)
      : (termMarks[s.name] ?? null);
    return subjectRow(s.name, s.fullMarks, obtained, scale);
  });

  const weakestSubject = active.reduce<{ name: string; pct: number } | null>(
    (acc, s) => {
      const mark = isAnnual
        ? calculateSubjectAnnualMark(student, s.name, school.termWeights)
        : termMarks[s.name];
      if (mark == null) return acc;
      const p = (mark / s.fullMarks) * 100;
      if (!acc || p < acc.pct) return { name: s.name, pct: p };
      return acc;
    },
    null,
  )?.name;

  const liveAttendance = useMemo(
    () => computeStudentAttendanceRate(student, attendanceRecords),
    [student, attendanceRecords],
  );
  const attendancePct = liveAttendance.pct;

  const autoRemark = generateAutoRemarks({
    gpa,
    grade,
    attendance: attendancePct ?? undefined,
    weakestSubject,
  });

  const examName =
    term === "term1"
      ? "প্রথম প্রান্তিক মূল্যায়ন"
      : term === "term2"
        ? "দ্বিতীয় প্রান্তিক মূল্যায়ন"
        : term === "term3"
          ? "তৃতীয় প্রান্তিক মূল্যায়ন"
          : "বার্ষিক সমন্বিত মূল্যায়ন (৩ প্রান্তিক সম্মিলিত)";

  // FLN Phase Averages for the 3 progress bars
  const flnPhaseAvgs = useMemo(
    () => ({
      baseline: {
        bangla: getPhaseAvg(flnRecords, student, "bangla", "baseline"),
        math: getPhaseAvg(flnRecords, student, "math", "baseline"),
        english: getPhaseAvg(flnRecords, student, "english", "baseline"),
      },
      midline: {
        bangla: getPhaseAvg(flnRecords, student, "bangla", "midline"),
        math: getPhaseAvg(flnRecords, student, "math", "midline"),
        english: getPhaseAvg(flnRecords, student, "english", "midline"),
      },
      endline: {
        bangla: getPhaseAvg(flnRecords, student, "bangla", "endline"),
        math: getPhaseAvg(flnRecords, student, "math", "endline"),
        english: getPhaseAvg(flnRecords, student, "english", "endline"),
      },
    }),
    [flnRecords, student],
  );

  const overallPhaseAvg = (phase: "baseline" | "midline" | "endline") => {
    const avgs = [
      flnPhaseAvgs[phase].bangla,
      flnPhaseAvgs[phase].math,
      flnPhaseAvgs[phase].english,
    ].filter((v): v is number => v != null);
    return avgs.length > 0
      ? avgs.reduce((a, b) => a + b, 0) / avgs.length
      : null;
  };

  return (
    <div className="report-card report-card-two-page mx-auto max-w-[980px] rounded-xl overflow-hidden border-2 border-bd-green-800 bg-white text-gray-900 shadow-xl print:border-0 print:rounded-none print:shadow-none print:max-w-none">
      {/* ============ PAGE 1: FRONT - RESULTS ============ */}
      <div className="report-page page-front p-4 sm:p-6 shadow-soft-lg print:p-2 print:rounded-none print:max-w-none print:w-full print:shadow-none">
        <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 mb-2.5 print:mb-1 print:h-1" />
        {/* School Header: logo, name, EIIN, location, academic year */}
        <div className="text-center relative pb-2.5 border-b-2 border-amber-400/60">
          {(() => {
            const safeLogoUrl = validateLogoDataUrl(school.logoUrl);
            return safeLogoUrl ? (
              <img
                src={safeLogoUrl}
                alt={`School crest: ${school.name}`}
                className="mx-auto h-12 sm:h-14 w-auto object-contain mb-1.5 print:h-11 print:w-auto"
              />
            ) : null;
          })()}
          <div className="text-2xl sm:text-3xl font-heading font-extrabold text-bd-green-950 tracking-tight">
            {school.name}
          </div>
          <div className="text-sm sm:text-base font-semibold text-slate-700 mt-0.5">
            {school.village ? `গ্রাম: ${school.village}` : ""}
            {school.postOffice ? `, পোস্ট: ${school.postOffice}` : ""}
            {school.upazila ? `, উপজেলা: ${school.upazila}` : ""}
            {school.district ? `, জেলা: ${school.district}` : ""}
          </div>
          <div className="text-sm text-slate-700 font-semibold mt-0.5 flex items-center justify-center gap-3 flex-wrap">
            <span>
              EIIN:{" "}
              <b className="text-bd-green-900 font-extrabold">
                {school.eiin || "১১০৫৪০"}
              </b>
            </span>
            <span>•</span>
            <span>
              শিক্ষাবর্ষ:{" "}
              <b className="text-bd-green-900 font-extrabold">
                {school.academicYear || "২০২৬"}
              </b>
            </span>
            <span>•</span>
            <span>
              মেয়াদ:{" "}
              <b className="text-bd-green-900 font-extrabold">
                {school.session || "২০২৬-২০২৭"}
              </b>
            </span>
          </div>
          <div
            lang="en"
            className="mt-2 inline-flex items-center gap-2 px-5 py-1 rounded-full bg-gradient-to-r from-bd-green-900 via-bd-green-800 to-bd-green-900 text-gold font-heading text-sm sm:text-base font-extrabold tracking-wider shadow-sm border border-amber-400/40"
          >
            <span>◆</span>
            <span>
              {isAnnual
                ? "ANNUAL PROGRESS & PROMOTION RECORD"
                : "ACADEMIC PROGRESS REPORT"}
            </span>
            <span>◆</span>
          </div>
          <div className="mt-2 text-sm sm:text-base font-bold flex items-center justify-center gap-2.5 flex-wrap">
            <span
              className={`px-3 py-0.5 rounded-lg border font-extrabold text-xs sm:text-sm ${isAnnual ? "bg-bd-green-900 text-gold border-amber-400/40" : "bg-bd-green-50 text-bd-green-950 border-bd-green-300"}`}
            >
              {examName}
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-slate-800">
              শ্রেণি:{" "}
              <b className="text-bd-green-950 font-extrabold">
                {classConfig.name}
              </b>
            </span>
          </div>
        </div>

        {/* Student Info Grid & Achievement Badge */}
        <div className="rc-info-card mt-2.5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 border-2 border-bd-green-200 rounded-xl p-2.5 bg-gradient-to-r from-bd-green-50/40 via-white to-amber-50/30 print:flex-row print:items-center">
          <div className="rc-info-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm sm:text-base flex-1 min-w-0 print:grid-cols-3">
            <div className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs">
              <span className="text-slate-600 font-bold block text-xs sm:text-sm">
                শিক্ষার্থীর নাম
              </span>
              <b className="text-bd-green-950 text-sm sm:text-base font-extrabold">
                {student.name}
              </b>
            </div>
            <div className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs">
              <span className="text-slate-600 font-bold block text-xs sm:text-sm">
                রোল নম্বর
              </span>
              <b className="text-bd-green-950 text-sm sm:text-base font-extrabold tabular-nums">
                {student.roll}
              </b>
            </div>
            <div className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs">
              <span className="text-slate-600 font-bold block text-xs sm:text-sm">
                মেধাক্রম (Rank)
              </span>
              <b className="text-bd-green-950 text-sm sm:text-base font-extrabold tabular-nums">
                {rank ?? "—"}
              </b>
            </div>
            <div className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs">
              <span className="text-slate-600 font-bold block text-xs sm:text-sm">
                অভিভাবকের নাম
              </span>
              <b className="text-gray-900 text-sm sm:text-base font-bold">
                {student.guardian || "—"}
              </b>
            </div>
            <div className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs">
              <span className="text-slate-600 font-bold block text-xs sm:text-sm">
                গ্রাম / ঠিকানা
              </span>
              <b className="text-gray-900 text-sm sm:text-base font-bold">
                {student.village || "—"}
              </b>
            </div>
            <div className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs">
              <span className="text-slate-600 font-bold block text-xs sm:text-sm">
                উপস্থিতির হার
              </span>
              <b
                className={`text-sm sm:text-base font-extrabold tabular-nums ${
                  attendancePct == null
                    ? "text-bd-green-950"
                    : attendancePct >= 90
                      ? "text-emerald-700"
                      : attendancePct >= 75
                        ? "text-amber-700"
                        : "text-rose-700"
                }`}
              >
                {attendancePct != null ? `${attendancePct}%` : "—"}
                {liveAttendance.totalDays > 0 && (
                  <span className="text-xs font-semibold text-slate-600 ml-1">
                    ({liveAttendance.presentDays}/{liveAttendance.totalDays}{" "}
                    দিন)
                  </span>
                )}
              </b>
            </div>
          </div>
          <div className="w-full lg:w-[180px] print:w-[180px] shrink-0 flex flex-col items-center justify-center p-2 pt-3 lg:pt-2 border-t lg:border-t-0 lg:border-l print:border-t-0 print:border-l border-bd-green-100 text-center">
            <span className="text-xs sm:text-sm text-slate-700 font-bold mb-1.5">
              অ্যাকাডেমিক সম্মাননা
            </span>
            <AchievementBadge grade={grade} gpa={gpa} />
          </div>
        </div>

        {/* Annual 3-Term Comparison */}
        {isAnnual && annualSummary && (
          <div className="mt-2 p-2 bg-emerald-50/60 border border-emerald-200 rounded-lg text-xs">
            <div className="font-bold text-emerald-950 flex items-center gap-1 mb-1.5 text-xs">
              <ProgressIcon size={12} className="text-emerald-800 shrink-0" />
              <span>
                ৩ প্রান্তিক ফলাফল অগ্রগতি ও ওজনযুক্ত সমন্বয় (Term-wise Weighting):
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 text-center print:grid-cols-4">
              <div className="bg-white p-1.5 rounded border border-emerald-100">
                <span className="text-slate-700 font-semibold block text-xs">
                  ১ম প্রান্তিক (৩৪%)
                </span>
                <b className="text-gray-900 text-xs">
                  {annualSummary.term1Pct != null
                    ? `${annualSummary.term1Pct.toFixed(1)}%`
                    : "—"}
                </b>
              </div>
              <div className="bg-white p-1.5 rounded border border-emerald-100">
                <span className="text-slate-700 font-semibold block text-xs">
                  ২য় প্রান্তিক (৩৩%)
                </span>
                <b className="text-gray-900 text-xs">
                  {annualSummary.term2Pct != null
                    ? `${annualSummary.term2Pct.toFixed(1)}%`
                    : "—"}
                </b>
              </div>
              <div className="bg-white p-1.5 rounded border border-emerald-100">
                <span className="text-slate-700 font-semibold block text-xs">
                  ৩য় প্রান্তিক (৩৩%)
                </span>
                <b className="text-gray-900 text-xs">
                  {annualSummary.term3Pct != null
                    ? `${annualSummary.term3Pct.toFixed(1)}%`
                    : "—"}
                </b>
              </div>
              <div className="bg-emerald-700 text-white p-1.5 rounded shadow-xs">
                <span className="text-emerald-100 block text-xs font-medium">
                  সমন্বিত বার্ষিক গড়
                </span>
                <b className="text-white text-xs font-heading">
                  {annualSummary.weightedAvgPct.toFixed(2)}%
                </b>
              </div>
            </div>
          </div>
        )}

        {/* Scholastic Area Table */}
        <div className="mt-3">
          <div className="text-sm sm:text-base font-heading font-extrabold text-bd-green-950 flex items-center gap-1.5 mb-1.5">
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
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-extrabold border ${r.status === "Pass" ? "bg-bd-green-100 text-bd-green-900 border-bd-green-300" : r.status === "Fail" ? "bg-bd-red-100 text-bd-red-800 border-bd-red-300" : "bg-amber-100 text-amber-950 border-amber-300"}`}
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

        {/* Summary Chips */}
        <div className="rc-summary-grid mt-3 grid grid-cols-2 lg:grid-cols-6 gap-2 text-center text-sm print:grid-cols-6">
          <div className="bg-bd-green-50/90 p-2 rounded-lg border border-bd-green-200">
            <span className="text-slate-700 font-bold block text-xs sm:text-sm">
              মোট নম্বর
            </span>
            <b className="text-bd-green-950 text-base font-extrabold">
              {total} / {totalFull}
            </b>
          </div>
          <div className="bg-bd-green-50/90 p-2 rounded-lg border border-bd-green-200">
            <span className="text-slate-700 font-bold block text-xs sm:text-sm">
              গড় শতকরা
            </span>
            <b className="text-bd-green-950 text-base font-extrabold">
              {avg.toFixed(2)}%
            </b>
          </div>
          <div className="bg-bd-green-50/90 p-2 rounded-lg border border-bd-green-200">
            <span className="text-slate-700 font-bold block text-xs sm:text-sm">
              সামগ্রিক GPA
            </span>
            <b className="text-bd-green-950 text-base font-extrabold">
              {gpa.toFixed(2)}
            </b>
          </div>
          <div className="bg-bd-green-50/90 p-2 rounded-lg border border-bd-green-200">
            <span className="text-slate-700 font-bold block text-xs sm:text-sm">
              গ্রেড
            </span>
            <b className="text-bd-green-950 text-base font-extrabold">
              {grade}
            </b>
          </div>
          <div className="bg-bd-green-50/90 p-2 rounded-lg border border-bd-green-200">
            <span className="text-slate-700 font-bold block text-xs sm:text-sm">
              ফলাফল
            </span>
            <b
              className={`text-base font-extrabold ${result === "Pass" ? "text-bd-green-800" : "text-bd-red-700"}`}
            >
              {result}
            </b>
          </div>
          <div className="bg-bd-green-50/90 p-2 rounded-lg border border-bd-green-200">
            <span className="text-slate-700 font-bold block text-xs sm:text-sm">
              পদোন্নতি
            </span>
            <b className="text-bd-green-950 text-sm sm:text-base font-extrabold">
              {promotionLabel(result)}
            </b>
          </div>
        </div>

        {/* FLN Progress Bars - 3 Phases */}
        <div className="mt-3 border border-bd-green-200 rounded-xl p-3 bg-bd-green-50/30">
          <div className="font-heading font-extrabold text-bd-green-950 flex items-center gap-1.5 mb-2 text-sm sm:text-base">
            <SparklesIcon
              size={14}
              className="w-3.5 h-3.5 text-amber-600 shrink-0"
            />
            <span>FLN অগ্রগতি সমাবেশ (৩ ফেজ)</span>
          </div>
          <div className="space-y-2">
            {[
              {
                phase: "baseline" as const,
                label: "বেইজলাইন (১ম পর্যায়)",
                color: "bg-blue-600",
              },
              {
                phase: "midline" as const,
                label: "মিডলাইন (২য় পর্যায়)",
                color: "bg-amber-500",
              },
              {
                phase: "endline" as const,
                label: "এন্ডলাইন (৩য় পর্যায়)",
                color: "bg-emerald-600",
              },
            ].map(({ phase, label, color }) => {
              const overall = overallPhaseAvg(phase);
              const bangla = flnPhaseAvgs[phase].bangla;
              const math = flnPhaseAvgs[phase].math;
              const english = flnPhaseAvgs[phase].english;
              return (
                <div
                  key={phase}
                  className="bg-white p-2 rounded-lg border border-bd-green-100"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-slate-800 text-xs sm:text-sm">
                      {label}
                    </span>
                    <span
                      className={`text-xs sm:text-sm font-extrabold ${overall != null ? (overall >= 60 ? "text-emerald-700" : overall >= 40 ? "text-amber-700" : "text-rose-700") : "text-slate-600"}`}
                    >
                      {overall != null ? `${overall.toFixed(1)}%` : "ডেটা নেই"}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden border border-gray-200">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${color}`}
                      style={{
                        width: `${Math.min(100, Math.max(0, overall ?? 0))}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
                    <span>
                      বাংলা: {bangla != null ? `${bangla.toFixed(1)}%` : "—"}
                    </span>
                    <span>
                      গণিত: {math != null ? `${math.toFixed(1)}%` : "—"}
                    </span>
                    <span>
                      English:{" "}
                      {english != null ? `${english.toFixed(1)}%` : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Co-Scholastic & Discipline */}
        <div className="rc-coscholastic-grid mt-2.5 grid grid-cols-1 lg:grid-cols-2 gap-2 text-xs sm:text-sm print:grid-cols-2">
          <div className="border border-bd-green-200 rounded-xl p-2 bg-white">
            <div className="font-heading font-extrabold text-bd-green-950 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs sm:text-sm">
              <StarIcon
                size={13}
                className="w-3.5 h-3.5 text-amber-600 shrink-0"
              />
              <span>CO-SCHOLASTIC AREA / সহ-শিক্ষাক্রমিক</span>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold">
                <span>কর্ম ও জীবনমুখী শিক্ষা</span>
                <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                  সন্তোষজনক
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold">
                <span>চারু ও কারুকলা</span>
                <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                  সন্তোষজনক
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold">
                <span>শারীরিক ও স্বাস্থ্য শিক্ষা</span>
                <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                  সন্তোষজনক
                </span>
              </div>
            </div>
          </div>
          <div className="border border-bd-green-200 rounded-xl p-2 bg-white">
            <div className="font-heading font-extrabold text-bd-green-950 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs sm:text-sm">
              <CheckIcon
                size={13}
                className="w-3.5 h-3.5 text-bd-green-700 shrink-0"
              />
              <span>DISCIPLINE & VALUES / শৃঙ্খলা ও মূল্যবোধ</span>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold">
                <span>নিয়মানুবর্তিতা</span>
                <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                  উত্তম
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold">
                <span>আন্তরিকতা ও শিষ্টাচার</span>
                <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                  উত্তম
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold">
                <span>আচরণ ও মূল্যবোধ</span>
                <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                  চমৎকার
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Grading Scale Legend */}
        <div
          tabIndex={0}
          role="region"
          aria-label="অফিসিয়াল গ্রেড স্কেল নির্দেশিকা"
          className="mt-2.5 border border-gray-200 rounded-lg p-2 bg-gray-50/80 text-xs text-slate-800"
        >
          <div className="font-extrabold text-slate-900 mb-1 flex items-center gap-1 text-xs sm:text-sm">
            <span>◆</span>
            <span>গ্রেডিং নির্দেশিকা (Official Grade Scale):</span>
          </div>
          <div className="rc-scale-grid grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 text-center font-semibold print:grid-cols-7">
            {[...scale]
              .sort((a, b) => b.minPercent - a.minPercent)
              .map((row, i, arr) => {
                const prevRow = i > 0 ? arr[i - 1] : undefined;
                const upper = prevRow ? prevRow.minPercent - 1 : 100;
                const rangeLabel =
                  upper >= row.minPercent
                    ? `${row.minPercent}-${upper}%:`
                    : `${row.minPercent}%+:`;
                return (
                  <div
                    key={`${row.grade}-${row.minPercent}`}
                    className="bg-white p-1 rounded border border-gray-200"
                  >
                    <b
                      className={
                        row.grade === "F"
                          ? "text-bd-red-700"
                          : "text-bd-green-900"
                      }
                    >
                      {rangeLabel}
                    </b>{" "}
                    {row.grade} ({row.gpa.toFixed(2)})
                  </div>
                );
              })}
          </div>
        </div>

        {/* Auto Remark */}
        <div className="mt-2.5 text-xs sm:text-sm font-semibold border-t border-bd-green-200 pt-1.5 flex items-center justify-between">
          <div>
            শিক্ষকের মূল্যায়ন ও পর্যবেক্ষণ:{" "}
            <b className="text-bd-green-950 font-extrabold">{autoRemark}</b>
          </div>
        </div>

        {/* Signatures */}
        <div className="rc-signatures mt-4 grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-3 text-xs sm:text-sm text-slate-800 font-bold print:flex print:justify-between">
          <div className="border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
            শ্রেণি শিক্ষক
            <br />
            <span className="text-xs font-medium text-gray-600 mt-0.5 block">
              {school.classTeacherName || "________________"}
            </span>
          </div>
          <div className="border-t-2 border-slate-500 pt-1 text-center font-extrabold text-gray-900 print:w-1/4">
            প্রধান শিক্ষক
            <br />
            <span className="text-xs font-medium text-gray-600 mt-0.5 block">
              {school.headTeacherName ||
                school.principalName ||
                "________________"}
            </span>
          </div>
          <div className="border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
            অভিভাবকের স্বাক্ষর
          </div>
        </div>
      </div>

      {/* ============ PAGE 2: BACK - FLN DETAILED ============ */}
      <div className="report-page page-back p-4 sm:p-6 shadow-soft-lg print:p-2 print:rounded-none print:max-w-none print:w-full print:shadow-none border-t-2 border-bd-green-800">
        <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 mb-2.5 print:mb-1 print:h-1" />
        <div className="text-center mb-3 pb-2 border-b-2 border-amber-400/50">
          <div className="text-xl sm:text-2xl font-heading font-extrabold text-bd-green-950">
            FLN রুব্রিক দক্ষতা বিস্তারিত প্রতিবেদন
          </div>
          <div className="text-sm font-bold text-slate-700 mt-0.5">
            {student.name} • রোল: {student.roll} • শ্রেণি: {classConfig.name}
            {attendancePct != null ? ` • উপস্থিতি: ${attendancePct}%` : ""}
          </div>
        </div>

        {(["bangla", "math", "english"] as const).map((subject) => {
          const skills = getFLSkills(subject);
          const subjectLabel =
            subject === "bangla"
              ? "বাংলা"
              : subject === "math"
                ? "গণিত"
                : "ইংরেজি";
          const headerTone =
            subject === "bangla"
              ? "bg-emerald-50 text-emerald-950"
              : subject === "math"
                ? "bg-sky-50 text-sky-950"
                : "bg-amber-50 text-amber-950";
          const baselineRec = findFLNRecord(
            flnRecords,
            student,
            subject,
            "baseline",
          );
          const midlineRec = findFLNRecord(
            flnRecords,
            student,
            subject,
            "midline",
          );
          const endlineRec = findFLNRecord(
            flnRecords,
            student,
            subject,
            "endline",
          );
          return (
            <div
              key={subject}
              className="mb-3 border border-bd-green-200 rounded-lg bg-white overflow-hidden"
            >
              <div
                className={`px-3 py-1.5 ${headerTone} border-b border-bd-green-200 font-heading font-extrabold text-sm flex items-center gap-1.5`}
              >
                <SparklesIcon size={12} />
                <span>{subjectLabel} — ১০টি দক্ষতা</span>
              </div>
              <div className="overflow-x-auto print:block print:overflow-visible">
                <table className="w-full min-w-[520px] print:min-w-0 table-fixed text-center border-collapse text-xs sm:text-sm">
                  <thead className="bg-bd-green-50 border-b border-bd-green-200">
                    <tr>
                      <th className="w-[44%] px-3 py-1.5 text-left font-extrabold text-slate-800 border-r border-bd-green-100">
                        দক্ষতা
                      </th>
                      <th className="w-[11%] px-2 py-1.5 font-extrabold text-slate-800 border-r border-bd-green-100">
                        পূর্ণমান
                      </th>
                      <th className="w-[15%] px-2 py-1.5 font-extrabold text-slate-800 border-r border-bd-green-100">
                        বেইজলাইন
                      </th>
                      <th className="w-[15%] px-2 py-1.5 font-extrabold text-slate-800 border-r border-bd-green-100">
                        মিডলাইন
                      </th>
                      <th className="w-[15%] px-2 py-1.5 font-extrabold text-slate-800">
                        এন্ডলাইন
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {skills.map((skill) => {
                      const bVal = baselineRec?.scores?.[skill.key];
                      const mVal = midlineRec?.scores?.[skill.key];
                      const eVal = endlineRec?.scores?.[skill.key];
                      const bPct =
                        bVal != null
                          ? `${((bVal / skill.maxScore) * 100).toFixed(0)}%`
                          : "—";
                      const mPct =
                        mVal != null
                          ? `${((mVal / skill.maxScore) * 100).toFixed(0)}%`
                          : "—";
                      const ePct =
                        eVal != null
                          ? `${((eVal / skill.maxScore) * 100).toFixed(0)}%`
                          : "—";
                      const isBRisk =
                        bVal != null && (bVal / skill.maxScore) * 100 < 40;
                      const isMRisk =
                        mVal != null && (mVal / skill.maxScore) * 100 < 40;
                      const isERisk =
                        eVal != null && (eVal / skill.maxScore) * 100 < 40;
                      return (
                        <tr
                          key={skill.key}
                          className="even:bg-slate-50/60 hover:bg-gray-50 transition-colors"
                        >
                          <td className="px-3 py-1.5 text-left text-xs sm:text-sm font-bold text-gray-900 border-r border-slate-200">
                            {skill.label}
                          </td>
                          <td className="px-2 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 border-r border-slate-200">
                            {skill.maxScore}
                          </td>
                          <td className="px-2 py-1.5 text-xs sm:text-sm border-r border-slate-200">
                            <span
                              className={`font-bold ${bVal == null ? "text-slate-600" : isBRisk ? "text-rose-700" : "text-bd-green-800"}`}
                            >
                              {bVal == null ? "—" : `${bVal} (${bPct})`}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-xs sm:text-sm border-r border-slate-200">
                            <span
                              className={`font-bold ${mVal == null ? "text-slate-600" : isMRisk ? "text-rose-700" : "text-bd-green-800"}`}
                            >
                              {mVal == null ? "—" : `${mVal} (${mPct})`}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-xs sm:text-sm">
                            <span
                              className={`font-bold ${eVal == null ? "text-slate-600" : isERisk ? "text-rose-700" : "text-bd-green-800"}`}
                            >
                              {eVal == null ? "—" : `${eVal} (${ePct})`}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}

        <p className="mt-2.5 text-xs font-semibold text-gray-700 text-center">
          লাল নম্বর → কাটঅফ ৪০% নিচে (অতিরিক্ত ত্রিবিধ নিরীক্ষা প্রয়োজন) • সবুজ →
          কাটঅফ উপরে
        </p>

        {/* Signatures on back page too */}
        <div className="rc-signatures mt-5 grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-3 text-xs sm:text-sm text-slate-800 font-bold print:flex print:justify-between">
          <div className="border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
            শ্রেণি শিক্ষক
            <br />
            <span className="text-xs font-medium text-gray-600 mt-0.5 block">
              {school.classTeacherName || "________________"}
            </span>
          </div>
          <div className="border-t-2 border-slate-500 pt-1 text-center font-extrabold text-gray-900 print:w-1/4">
            প্রধান শিক্ষক
            <br />
            <span className="text-xs font-medium text-gray-600 mt-0.5 block">
              {school.headTeacherName ||
                school.principalName ||
                "________________"}
            </span>
          </div>
          <div className="border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
            অভিভাবকের স্বাক্ষর
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ReportCard() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id || SCHOOL_ID;
  const [params, setParams] = useSearchParams();
  const rawClass = Number(params.get("classId") || params.get("class")) || 1;
  const rawStudent = params.get("studentId") || params.get("student") || "";
  const [roll, setRoll] = useState<string | null>(params.get("roll"));
  const rawTerm = params.get("term");
  const initialTerm =
    rawTerm === "term1" ||
    rawTerm === "term2" ||
    rawTerm === "term3" ||
    rawTerm === "annual"
      ? rawTerm
      : "term1";

  const [classId, setClassId] = useState<number>(rawClass);
  const [studentId, setStudentId] = useState<string>(rawStudent);
  const [batch, setBatch] = useState(false);
  const [term, setTerm] = useState<"term1" | "term2" | "term3" | "annual">(
    initialTerm,
  );
  const [showWaModal, setShowWaModal] = useState(false);
  const [waPhone, setWaPhone] = useState("");
  const [editableMessage, setEditableMessage] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);
  const [copied, setCopied] = useState(false);
  const waTriggerRef = useRef<HTMLButtonElement | null>(null);
  const waModalRef = useRef<HTMLDivElement | null>(null);
  const [preflightIncomplete, setPreflightIncomplete] = useState<
    { id: string; name: string; roll: number; missing: string[] }[] | null
  >(null);

  useEffect(() => {
    if (!showWaModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowWaModal(false);
        waTriggerRef.current?.focus();
      }
      if (e.key === "Tab" && waModalRef.current) {
        const focusable = waModalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    const firstInput =
      waModalRef.current?.querySelector<HTMLElement>("input, button");
    firstInput?.focus();
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showWaModal]);

  const dbTimedOut = useDbFallbackTimeout(2500);
  const allClassesRaw = useLiveQuery(
    () => db.classes.orderBy("id").toArray(),
    [],
    [] as ClassConfig[],
  );
  const allClasses =
    allClassesRaw.length > 0
      ? allClassesRaw
      : dbTimedOut
        ? DEFAULT_CLASSES
        : allClassesRaw;
  const classConfigRaw = useLiveQuery(
    () =>
      schoolId
        ? db.classes
            .where("schoolId")
            .equals(schoolId)
            .and((c) => c.id === classId)
            .first()
        : db.classes.get(classId),
    [schoolId, classId],
  );
  const classConfig =
    classConfigRaw ??
    (dbTimedOut
      ? (DEFAULT_CLASSES.find((c) => c.id === classId) ?? DEFAULT_CLASSES[0])
      : undefined);
  const studentsRaw = useLiveQuery(
    () =>
      schoolId
        ? db.students
            .where("schoolId")
            .equals(schoolId)
            .and((s) => s.classId === classId)
            .toArray()
        : db.students.where("classId").equals(classId).toArray(),
    [schoolId, classId],
  );
  const students = useMemo(
    () => studentsRaw ?? (dbTimedOut ? EMPTY_STUDENTS : undefined),
    [studentsRaw, dbTimedOut],
  );
  const scaleRaw = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const scale =
    scaleRaw && scaleRaw.length > 0
      ? scaleRaw
      : dbTimedOut
        ? DEFAULT_GRADING_SCALE
        : scaleRaw;
  const schoolRaw = useLiveQuery(() => db.school.get("school"));
  const school = schoolRaw ?? (dbTimedOut ? DEFAULT_SCHOOL : undefined);
  const flnRecords = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );
  const attendanceRecords = useLiveQuery(
    () =>
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : db.attendance.toArray(),
    [schoolId],
  );

  const sorted = useMemo(
    () => [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students],
  );
  const ranks = useMemo(() => {
    if (!classConfig || !students) return {};
    if (term === "annual") {
      return scale
        ? calculateAnnualMeritRank(
            students,
            classConfig,
            scale,
            school?.termWeights,
          )
        : {};
    }
    return calculateMeritRank(students, classConfig, term);
  }, [students, classConfig, term, scale, school?.termWeights]);

  const batchIncomplete = useMemo(() => {
    if (!batch || !classConfig || !scale || !sorted) return [];
    if (term === "annual") {
      return sorted.filter(
        (s) =>
          calculateAnnualSummary(s, classConfig, scale, school?.termWeights)
            .result === "Incomplete",
      );
    }
    return sorted.filter(
      (s) => calculateResult(s, classConfig, scale, term) === "Incomplete",
    );
  }, [batch, classConfig, scale, sorted, term, school?.termWeights]);

  const selected = useMemo(() => {
    if (!sorted || sorted.length === 0) return undefined;
    if (studentId) {
      const match = sorted.find((s) => s.id === studentId);
      if (match) return match;
    }
    if (roll) {
      const matchRoll = sorted.find((s) => s.roll === Number(roll));
      if (matchRoll) return matchRoll;
    }
    return sorted[0];
  }, [sorted, studentId, roll]);

  useEffect(() => {
    if (selected && selected.id !== studentId) setStudentId(selected.id);
  }, [selected, studentId]);

  const lastWrittenParamsRef = useRef<string | null>(null);

  useEffect(() => {
    if (!students) return;
    const next = new URLSearchParams();
    next.set("classId", String(classId));
    if (term !== "term1") next.set("term", term);
    if (!batch && selected?.id) {
      next.set("studentId", selected.id);
      if (selected.roll) next.set("roll", String(selected.roll));
    }
    const nextStr = next.toString();
    if (params.toString() !== nextStr) {
      lastWrittenParamsRef.current = nextStr;
      setParams(next, { replace: true });
    }
  }, [
    students,
    classId,
    selected?.id,
    selected?.roll,
    batch,
    term,
    params,
    setParams,
  ]);

  useEffect(() => {
    const currentStr = params.toString();
    if (lastWrittenParamsRef.current === currentStr) {
      lastWrittenParamsRef.current = null;
      return;
    }
    const parsed = parseAppSearchParams(params);
    if (parsed.classId !== undefined) setClassId(parsed.classId);
    if (parsed.term !== undefined) setTerm(parsed.term);
    if (parsed.studentId !== undefined) setStudentId(parsed.studentId);
    if (parsed.roll !== undefined) setRoll(String(parsed.roll));
  }, [params]);

  useEffect(() => {
    const firstClass = allClasses[0];
    if (firstClass && !allClasses.some((c) => c.id === classId)) {
      setClassId(firstClass.id);
      setStudentId("");
    }
  }, [allClasses, classId]);

  useEffect(() => {
    if (selected) {
      setWaPhone(selected?.phone || selected?.guardianPhone || "");
      setCopied(false);
      setConsentChecked(false);
    }
  }, [selected]);

  const phoneVal = useMemo(() => validateBdPhone(waPhone), [waPhone]);

  const waMessage = useMemo(() => {
    if (!selected || !classConfig || !school || !scale) return "";
    const termTitle =
      term === "term1"
        ? "প্রথম প্রান্তিক মূল্যায়ন"
        : term === "term2"
          ? "দ্বিতীয় প্রান্তিক মূল্যায়ন"
          : term === "term3"
            ? "তৃতীয় প্রান্তিক মূল্যায়ন"
            : "বার্ষিক সমন্বিত ফলাফল";
    const attendancePct = computeStudentAttendanceRate(
      selected,
      attendanceRecords ?? [],
    ).pct;
    if (term === "annual") {
      const summary = calculateAnnualSummary(
        selected,
        classConfig,
        scale,
        school.termWeights,
      );
      const totalFull = getActiveSubjects(classConfig).reduce(
        (sum, s) => sum + s.fullMarks,
        0,
      );
      const annualTotal = Math.round(
        (summary.weightedAvgPct / 100) * totalFull,
      );
      return generateWhatsAppMessage({
        student: selected,
        termTitle,
        total: annualTotal,
        avgPct: summary.weightedAvgPct,
        gpa: summary.gpa,
        grade: summary.grade,
        merit: ranks[selected.id],
        schoolName: school.name,
        attendancePct,
      });
    }
    const total = calculateTotal(selected, classConfig, term);
    const avgPct = calculateAverage(selected, classConfig, term);
    const { gpa, grade } = lookupGpaAndGrade(avgPct, scale);
    return generateWhatsAppMessage({
      student: selected,
      termTitle,
      total,
      avgPct,
      gpa,
      grade,
      merit: ranks[selected.id],
      schoolName: school.name,
      attendancePct,
    });
  }, [selected, classConfig, school, scale, term, ranks, attendanceRecords]);

  useEffect(() => {
    if (waMessage) setEditableMessage(waMessage);
  }, [waMessage]);

  const visible = useMemo(
    () => (batch ? sorted : selected ? [selected] : []),
    [batch, sorted, selected],
  );

  const printAction = usePrintAction();

  const handlePrint = () => {
    if (!classConfig || !school || !students || !scale) return;
    const incomplete = incompleteStudents(
      visible,
      classConfig,
      term,
      flnRecords ?? [],
    );
    if (incomplete.length > 0) {
      setPreflightIncomplete(incomplete);
      return;
    }
    void printAction.run();
  };

  if (!classConfig || !scale || scale.length === 0 || !school || !students) {
    return <p className="text-gray-500 p-4">লোড হচ্ছে…</p>;
  }
  const termLabel =
    term === "term1"
      ? "প্রথম প্রান্তিক মূল্যায়ন"
      : term === "term2"
        ? "দ্বিতীয় প্রান্তিক মূল্যায়ন"
        : term === "term3"
          ? "তৃতীয় প্রান্তিক মূল্যায়ন"
          : "বার্ষিক সমন্বিত ফলাফল সারাংশ";

  return (
    <div>
      <div className="no-print space-y-3.5 mb-4 sm:mb-5 print:mb-0">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
          <h1 className="text-xl sm:text-2xl xl:text-3xl font-heading font-bold text-bd-green-900 dark:text-emerald-300">
            ফলাফল কার্ড (২-পৃষ্ঠা A4)
          </h1>
          <div className="flex flex-wrap items-stretch gap-1 rounded-lg bg-gray-100 dark:bg-slate-800 p-1 border border-gray-200 dark:border-slate-700 text-xs font-semibold w-full xl:w-auto">
            <button
              type="button"
              onClick={() => setTerm("term1")}
              className={`flex-1 xl:flex-initial min-w-fit px-2.5 sm:px-3 py-1.5 rounded-md transition-all text-center whitespace-nowrap ${term === "term1" ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-sm font-bold" : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 font-medium"}`}
            >
              ১ম প্রান্তিক
            </button>
            <button
              type="button"
              onClick={() => setTerm("term2")}
              className={`flex-1 xl:flex-initial min-w-fit px-2.5 sm:px-3 py-1.5 rounded-md transition-all text-center whitespace-nowrap ${term === "term2" ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-sm font-bold" : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 font-medium"}`}
            >
              ২য় প্রান্তিক
            </button>
            <button
              type="button"
              onClick={() => setTerm("term3")}
              className={`flex-1 xl:flex-initial min-w-fit px-2.5 sm:px-3 py-1.5 rounded-md transition-all text-center whitespace-nowrap ${term === "term3" ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-sm font-bold" : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 font-medium"}`}
            >
              ৩য় প্রান্তিক
            </button>
            <button
              type="button"
              onClick={() => setTerm("annual")}
              className={`flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-md transition-all whitespace-nowrap ${term === "annual" ? "bg-bd-green-800 text-white shadow-sm font-bold" : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 font-medium"}`}
            >
              <StarIcon
                size={12}
                className={
                  term === "annual"
                    ? "text-amber-300 shrink-0"
                    : "text-amber-600 shrink-0"
                }
              />
              <span>বার্ষিক সারাংশ</span>
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-stretch gap-1.5">
          {(allClasses.length ? allClasses : []).map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => setClassId(cls.id)}
              className={`flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-all duration-200 whitespace-nowrap ${classId === cls.id ? "tab-active" : "tab-inactive"}`}
            >
              {cls.name}
            </button>
          ))}
        </div>
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
          {!batch && (
            <select
              className="w-full xl:w-auto xl:min-w-[240px] xl:max-w-xs rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 min-h-[38px] text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
              value={selected?.id ?? ""}
              onChange={(e) => setStudentId(e.target.value)}
              aria-label="শিক্ষার্থী বাছুন"
            >
              {sorted.map((s) => (
                <option key={s.id} value={s.id}>
                  রোল {s.roll} — {s.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2 w-full xl:w-auto xl:ml-auto">
            {!batch && selected && (
              <button
                ref={waTriggerRef}
                type="button"
                onClick={() => setShowWaModal(true)}
                className="w-full lg:w-auto inline-flex items-center justify-center rounded-lg border px-3.5 py-2 min-h-[38px] text-xs font-semibold gap-1.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap"
              >
                <WhatsAppIcon size={15} className="text-whatsapp shrink-0" />
                <span>অভিভাবক বার্তা (WhatsApp)</span>
              </button>
            )}
            <label className="hidden xl:inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-300 shrink-0">
              <input
                type="checkbox"
                checked={batch}
                onChange={(e) => setBatch(e.target.checked)}
                className="rounded border-gray-300 text-bd-green-600 focus:ring-bd-green-500"
                aria-label="ব্যাচ প্রিন্ট (পুরো ক্লাস)"
              />
              <span>ব্যাচ প্রিন্ট (পুরো ক্লাস)</span>
            </label>
            <div className="flex flex-nowrap items-stretch gap-2 w-full lg:w-auto min-w-0">
              <div className="flex flex-1 lg:flex-initial min-w-0 gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setBatch(false)}
                  className={`flex-1 lg:flex-initial inline-flex items-center justify-center px-2.5 sm:px-3 py-1.5 min-h-[30px] text-micro sm:text-xs font-semibold rounded-md transition-all whitespace-nowrap text-center ${
                    !batch
                      ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  একক শিক্ষার্থী
                </button>
                <button
                  type="button"
                  onClick={() => setBatch(true)}
                  aria-label="পুরো শ্রেণি প্রিন্ট"
                  className={`flex-1 lg:flex-initial inline-flex items-center justify-center px-2.5 sm:px-3 py-1.5 min-h-[30px] text-micro sm:text-xs font-semibold rounded-md transition-all whitespace-nowrap text-center ${
                    batch
                      ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  <span>
                    পুরো শ্রেণি
                    <span className="hidden md:inline"> প্রিন্ট</span>
                  </span>
                </button>
              </div>
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 min-h-[38px] rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white text-micro sm:text-xs font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                onClick={handlePrint}
                disabled={printAction.inFlight}
                aria-label="প্রিন্ট করুন"
              >
                <PrinterIcon size={14} className="shrink-0" />
                <span>
                  প্রিন্ট করুন <span className="hidden lg:inline">(২ পৃষ্ঠা)</span>
                </span>
              </button>
            </div>
          </div>
        </div>
        {batch && (
          <p className="text-sm text-slate-700 font-medium">
            ব্যাচ মোড: এই ক্লাসের {sorted.length} জন শিক্ষার্থীর জন্য ২-পৃষ্ঠা করে তৈরি
            হবে ({termLabel})।
          </p>
        )}
        {batch && batchIncomplete.length > 0 && (
          <div className="no-print rounded-lg border border-amber-200 bg-amber-50 p-3 mb-3 flex items-start gap-3">
            <AlertCircleIcon
              size={20}
              className="text-amber-600 shrink-0 mt-0.5"
            />
            <div className="text-sm">
              <p className="font-semibold text-amber-900">
                ⚠️ {batchIncomplete.length} জন শিক্ষার্থীর নম্বর অসম্পূর্ণ রয়েছে
              </p>
              <p className="mt-1 text-amber-800 dark:text-amber-200">
                নম্বর পূরণের জন্য{" "}
                <Link
                  to="/app/data-entry"
                  className="underline font-medium text-bd-green-800 dark:text-emerald-300 hover:text-bd-green-700"
                >
                  নম্বর এন্ট্রি পেজে যান
                </Link>
                。
              </p>
            </div>
          </div>
        )}
      </div>

      {showWaModal && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm no-print">
          <div
            ref={waModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wa-modal-title"
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl max-w-lg w-full p-5 border border-bd-green-100 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <WhatsAppIcon size={18} className="text-whatsapp" />
                <h3
                  id="wa-modal-title"
                  className="font-heading font-bold text-gray-900 dark:text-slate-100 text-base sm:text-lg"
                >
                  অভিভাবক যোগাযোগ (WhatsApp বার্তা)
                </h3>
              </div>
              <button
                onClick={() => {
                  setShowWaModal(false);
                  waTriggerRef.current?.focus();
                }}
                className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 p-1 rounded-lg transition-colors"
                aria-label="বার্তা উইন্ডো বন্ধ করুন"
              >
                <CloseIcon size={15} />
              </button>
            </div>
            <div className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="wa-phone-input"
                  className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1"
                >
                  অভিভাবকের ফোন নম্বর (WhatsApp):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="wa-phone-input"
                    type="tel"
                    value={waPhone}
                    onChange={(e) => setWaPhone(e.target.value)}
                    placeholder="যেমন: 01712345678"
                    aria-label="অভিভাবকের WhatsApp মোবাইল নম্বর"
                    className="glass-input flex-1 text-sm font-mono"
                  />
                  {selected.phone && (
                    <span className="inline-flex items-center gap-1 text-xs text-bd-green-700 dark:text-emerald-400 font-medium whitespace-nowrap">
                      <CheckIcon size={11} />
                      <span>সংরক্ষিত নম্বর</span>
                    </span>
                  )}
                </div>
                {!waPhone.trim() ? (
                  <p className="text-xs text-amber-900 dark:text-amber-300 mt-1 font-medium">
                    ⚠️ কোনো ফোন নম্বর দেওয়া হয়নি — নিচে বার্তা কপি করে অফলাইনে
                    পাঠাতে পারেন।
                  </p>
                ) : !phoneVal.valid ? (
                  <p className="text-xs text-rose-700 dark:text-rose-400 mt-1 font-medium">
                    ❌ {phoneVal.error}
                  </p>
                ) : (
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1 font-medium">
                    ✓ সঠিক বাংলাদেশি মোবাইল নম্বর
                  </p>
                )}
              </div>
              {phoneVal.valid && (
                <div className="bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 rounded-xl p-3 text-xs text-emerald-950 dark:text-emerald-200">
                  <span className="text-slate-700 dark:text-slate-300 font-medium block">
                    প্রাপকের নম্বর নিশ্চিতকরণ (Privacy Masked):
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <b
                      lang="en"
                      className="font-mono text-sm tracking-wider text-emerald-900 dark:text-emerald-200"
                    >
                      {phoneVal.masked}
                    </b>
                    <span className="text-emerald-800 dark:text-emerald-300 text-xs font-mono">
                      (+{phoneVal.whatsappNumber})
                    </span>
                  </div>
                </div>
              )}
              <label
                htmlFor="wa-consent-checkbox"
                className="flex items-start gap-2.5 text-xs text-gray-700 dark:text-slate-300 cursor-pointer select-none bg-gray-50 dark:bg-slate-800/80 p-2.5 rounded-xl border border-gray-200 dark:border-slate-700"
              >
                <input
                  id="wa-consent-checkbox"
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-bd-green-700 focus:ring-bd-green-500"
                />
                <span>
                  অভিভাবকের সাথে যোগাযোগের সম্মতি গ্রহণ করা হয়েছে এবং ফলাফল কার্ড
                  পাঠানোর অনুমতি রয়েছে।
                </span>
              </label>
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label
                    htmlFor="wa-message-preview"
                    className="block text-xs font-semibold text-gray-700 dark:text-slate-300"
                  >
                    বার্তা প্রিভিউ (সম্পাদনাযোগ্য):
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(editableMessage)
                        .then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        })
                        .catch((err: unknown) => {
                          reportError(err, "ReportCard.clipboardWrite");
                        });
                    }}
                    className="inline-flex items-center gap-1 text-xs text-bd-green-700 dark:text-emerald-400 hover:text-bd-green-900 dark:hover:text-emerald-300 font-semibold"
                  >
                    {copied ? (
                      <>
                        <CheckIcon size={11} />
                        <span>কপি হয়েছে!</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon size={11} />
                        <span>মেসেজ কপি করুন</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  id="wa-message-preview"
                  rows={7}
                  value={editableMessage}
                  onChange={(e) => setEditableMessage(e.target.value)}
                  aria-label="সম্পাদনাযোগ্য WhatsApp বার্তা প্রিভিউ"
                  className="w-full text-xs font-mono p-3 rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-800 dark:text-slate-200 leading-relaxed focus:bg-white dark:focus:bg-slate-800 focus:border-bd-green-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowWaModal(false);
                    waTriggerRef.current?.focus();
                  }}
                  className="btn-secondary text-xs sm:text-sm"
                >
                  বন্ধ করুন
                </button>
                <a
                  href={
                    phoneVal.valid && consentChecked && editableMessage.trim()
                      ? `https://wa.me/${phoneVal.whatsappNumber}?text=${encodeURIComponent(editableMessage)}`
                      : undefined
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-disabled={
                    !(
                      phoneVal.valid &&
                      consentChecked &&
                      editableMessage.trim()
                    )
                  }
                  className={`inline-flex items-center justify-center rounded-xl font-semibold transition-all text-xs sm:text-sm px-5 py-2.5 min-h-[44px] gap-1.5 ${phoneVal.valid && consentChecked && editableMessage.trim() ? "bg-whatsapp hover:bg-emerald-600 text-white shadow-md" : "opacity-50 pointer-events-none bg-gray-300 dark:bg-slate-700 text-gray-600 dark:text-slate-400 border border-gray-300 dark:border-slate-600 cursor-not-allowed"}`}
                >
                  <WhatsAppIcon size={14} />
                  <span>WhatsApp-এ খুলুন</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pre-flight warning dialog */}
      {preflightIncomplete && preflightIncomplete.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm no-print">
          <div className="bg-rose-50 dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 rounded-2xl shadow-xl max-w-lg w-full p-6">
            <div className="flex items-start gap-3 mb-4">
              <AlertCircleIcon
                size={24}
                className="text-rose-600 dark:text-rose-400 shrink-0"
              />
              <div>
                <h3 className="font-heading font-bold text-rose-900 dark:text-rose-200 text-lg mb-1">
                  প্রিন্ট-পূর্ব সতর্কতা (Pre-flight Check)
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  নিম্নলিখিত শিক্ষার্থীর নম্বর বা FLN ডেটা অসম্পূর্ণ আছে — প্রিন্ট করা
                  যাবে না যতক্ষণ পর্যন্ত পূরণ না করেন:
                </p>
              </div>
            </div>
            <div className="space-y-2 mb-4 max-h-64 overflow-y-auto">
              {preflightIncomplete.map((s) => (
                <div
                  key={s.id}
                  className="bg-white dark:bg-slate-800 p-3 rounded-lg border border-rose-100 dark:border-slate-700"
                >
                  <div className="flex justify-between items-start mb-1">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      রোল {s.roll} — {s.name}
                    </span>
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded">
                      সতর্কতা
                    </span>
                  </div>
                  <div className="text-sm text-slate-600 dark:text-slate-300">
                    অনুপস্থিত: {s.missing.join(", ")}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPreflightIncomplete(null)}
                className="btn-secondary text-sm font-medium"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={printAction.inFlight}
                onClick={() => {
                  setPreflightIncomplete(null);
                  void printAction.run();
                }}
                className="btn-primary text-sm font-medium disabled:opacity-50"
              >
                নতুবাও প্রিন্ট করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {visible.map((student) => (
        <ReportCardView
          key={student.id}
          student={student}
          classConfig={classConfig}
          scale={scale}
          school={school}
          rank={ranks[student.id]}
          term={term}
          flnRecords={flnRecords ?? []}
          attendanceRecords={attendanceRecords ?? []}
        />
      ))}
    </div>
  );
}
