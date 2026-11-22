import { useState, useEffect, useMemo, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useSearchParams, Link } from "react-router-dom";
import { db } from "../db/schema";
import {
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  calculateMeritRank,
  calculateAnnualSummary,
  getStudentTermMarks,
  generateAutoRemarks,
  generateWhatsAppMessage,
  passThreshold,
  getActiveSubjects,
} from "../lib/calculations";
import { useAuth } from "../contexts/AuthContext";
import { validateBdPhone } from "../lib/phone";
import type {
  Student,
  ClassConfig,
  GradingScaleRow,
  School,
  TermKey,
  FLNPhaseRecord,
} from "../types";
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
} from "../components/Icons";
import {
  SUBTASKS_BANGLA,
  SUBTASKS_MATH,
  SUBTASKS_ENGLISH,
} from "./FLNRubricEntry";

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

function ReportCardView({
  student,
  classConfig,
  scale,
  school,
  rank,
  term = "term1",
  flnRecords,
}: {
  student: Student;
  classConfig: ClassConfig;
  scale: GradingScaleRow[];
  school: School;
  rank?: number;
  term?: "term1" | "term2" | "term3" | "annual";
  flnRecords: FLNPhaseRecord[];
}) {
  const active = getActiveSubjects(classConfig);
  const isAnnual = term === "annual";
  const activeTermKey: TermKey = isAnnual ? "term1" : term;
  const termMarks = getStudentTermMarks(student, activeTermKey);

  // Annual Summary calculation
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

  const rows = active.map((s) =>
    subjectRow(s.name, s.fullMarks, termMarks[s.name] ?? null, scale),
  );

  // Find weakest subject for remark
  const weakestSubject = active.reduce<{ name: string; pct: number } | null>(
    (acc, s) => {
      const mark = termMarks[s.name];
      if (mark == null) return acc;
      const p = (mark / s.fullMarks) * 100;
      if (!acc || p < acc.pct) return { name: s.name, pct: p };
      return acc;
    },
    null,
  )?.name;

  const autoRemark = generateAutoRemarks({
    gpa,
    grade,
    attendance: student.attendance,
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

  return (
    <div className="report-card mx-auto max-w-[780px] border-2 border-bd-green-800 rounded-xl p-4 sm:p-5 bg-white text-gray-900 shadow-soft-lg print:border print:border-gray-800 print:shadow-none print:p-2.5 print:rounded-none print:max-w-none print:w-full">
      {/* Header Banner - Royal Theme */}
      <div className="text-center relative pb-2 border-b-2 border-gold/40">
        <div className="text-xl sm:text-2xl font-heading font-bold text-bd-green-900 tracking-tight">
          {school.name}
        </div>
        <div className="text-xs text-slate-700 font-medium mt-0.5">
          {school.village ? `গ্রাম: ${school.village}` : ""}
          {school.postOffice ? `, পোস্ট: ${school.postOffice}` : ""}
          {school.upazila ? `, উপজেলা: ${school.upazila}` : ""}
          {school.district ? `, জেলা: ${school.district}` : ""}
        </div>
        <div className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-gradient-to-r from-bd-green-900 via-bd-green-800 to-bd-green-900 text-gold font-heading text-xs font-bold tracking-wider shadow-xs">
          <span>◆</span>
          <span>
            {isAnnual
              ? "ANNUAL PROGRESS & PROMOTION RECORD"
              : "ACADEMIC PROGRESS REPORT"}
          </span>
          <span>◆</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-700 font-semibold flex items-center justify-center gap-2.5 flex-wrap">
          <span
            className={`px-2 py-0.5 rounded border font-bold text-xs ${isAnnual ? "bg-bd-green-900 text-gold border-gold/30" : "bg-bd-green-50 text-bd-green-900 border-bd-green-200"}`}
          >
            {examName}
          </span>
          <span className="text-slate-600">•</span>
          <span>
            শিক্ষাবর্ষ: <b className="text-bd-green-900">২০২৬</b>
          </span>
          <span className="text-slate-600">•</span>
          <span>
            শ্রেণি: <b className="text-bd-green-900">{classConfig.name}</b>
          </span>
        </div>
      </div>

      {/* Student Info Grid & Achievement Badge */}
      <div className="mt-2 flex flex-row items-center justify-between gap-2 border border-bd-green-200 rounded-lg p-1.5 bg-bd-green-50/25">
        <div className="grid grid-cols-3 gap-1.5 text-xs flex-1">
          <div className="bg-white/95 px-2 py-0.5 rounded border border-bd-green-100">
            <span className="text-slate-700 font-semibold block text-xs">
              শিক্ষার্থীর নাম
            </span>
            <b className="text-bd-green-950 text-xs font-semibold">
              {student.name}
            </b>
          </div>
          <div className="bg-white/95 px-2 py-0.5 rounded border border-bd-green-100">
            <span className="text-slate-700 font-semibold block text-xs">
              রোল নম্বর
            </span>
            <b className="text-bd-green-950 text-xs font-semibold">
              {student.roll}
            </b>
          </div>
          <div className="bg-white/95 px-2 py-0.5 rounded border border-bd-green-100">
            <span className="text-slate-700 font-semibold block text-xs">
              মেধাক্রম (Rank)
            </span>
            <b className="text-bd-green-950 text-xs font-semibold">
              {rank ?? "—"}
            </b>
          </div>
          <div className="bg-white/95 px-2 py-0.5 rounded border border-bd-green-100">
            <span className="text-slate-700 font-semibold block text-xs">
              অভিভাবকের নাম
            </span>
            <b className="text-gray-800 text-xs font-semibold">
              {student.guardian || "—"}
            </b>
          </div>
          <div className="bg-white/95 px-2 py-0.5 rounded border border-bd-green-100">
            <span className="text-slate-700 font-semibold block text-xs">
              গ্রাম / ঠিকানা
            </span>
            <b className="text-gray-800 text-xs font-semibold">
              {student.village || "—"}
            </b>
          </div>
          <div className="bg-white/95 px-2 py-0.5 rounded border border-bd-green-100">
            <span className="text-slate-700 font-semibold block text-xs">
              উপস্থিতির হার
            </span>
            <b className="text-bd-green-950 text-xs font-semibold">
              {student.attendance != null ? `${student.attendance}%` : "—"}
            </b>
          </div>
        </div>
        <div className="w-[160px] shrink-0 flex flex-col items-center justify-center p-1 text-center">
          <span className="text-xs text-slate-700 font-semibold mb-0.5">
            অ্যাকাডেমিক সম্মাননা:
          </span>
          <AchievementBadge grade={grade} gpa={gpa} />
        </div>
      </div>

      {/* Annual 3-Term Comparison Box (When in Annual Mode) */}
      {isAnnual && annualSummary && (
        <div className="mt-2 p-2 bg-emerald-50/60 border border-emerald-200 rounded-lg text-xs">
          <div className="font-bold text-emerald-950 flex items-center gap-1 mb-1.5 text-xs">
            <ProgressIcon size={12} className="text-emerald-800 shrink-0" />
            <span>
              ৩ প্রান্তিক ফলাফল অগ্রগতি ও ওজনযুক্ত সমন্বয় (Term-wise Weighting):
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 text-center">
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
      <div className="mt-2.5">
        <div className="text-xs font-heading font-bold text-bd-green-900 flex items-center gap-1 mb-1">
          <span className="text-bd-green-700">■</span>
          <span>SCHOLASTIC AREA / শিক্ষাক্রমিক বিষয়ভিত্তিক মূল্যায়ন</span>
        </div>
        <div
          tabIndex={0}
          role="region"
          aria-label="শিক্ষাক্রমিক বিষয়ভিত্তিক মূল্যায়ন ফলাফল টেবিল"
          className="overflow-x-auto"
        >
          <table className="w-full border-collapse text-xs leading-4 min-w-[580px]">
            <thead>
              <tr className="bg-gradient-to-r from-bd-green-900 to-bd-green-800 text-white">
                <th
                  scope="col"
                  className="border border-bd-green-700 px-2 py-1 text-left font-semibold"
                >
                  বিষয় (Subject)
                </th>
                <th
                  scope="col"
                  className="border border-bd-green-700 px-1.5 py-1 text-center font-semibold w-14"
                >
                  পূর্ণমান
                </th>
                <th
                  scope="col"
                  className="border border-bd-green-700 px-1.5 py-1 text-center font-semibold w-14"
                >
                  প্রাপ্ত
                </th>
                <th
                  scope="col"
                  className="border border-bd-green-700 px-1.5 py-1 text-center font-semibold w-14"
                >
                  %
                </th>
                <th
                  scope="col"
                  className="border border-bd-green-700 px-1.5 py-1 text-center font-semibold w-14"
                >
                  GPA
                </th>
                <th
                  scope="col"
                  className="border border-bd-green-700 px-1.5 py-1 text-center font-semibold w-14"
                >
                  গ্রেড
                </th>
                <th
                  scope="col"
                  className="border border-bd-green-700 px-1.5 py-1 text-center font-semibold w-16"
                >
                  স্ট্যাটাস
                </th>
                <th
                  scope="col"
                  className="border border-bd-green-700 px-2 py-1 text-left font-semibold"
                >
                  মন্তব্য
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.name}
                  className="hover:bg-bd-green-50/30 transition-colors duration-150"
                >
                  <td className="border border-bd-green-200 px-2 py-1 font-semibold text-gray-800">
                    {r.name}
                  </td>
                  <td className="border border-bd-green-200 px-1.5 py-1 text-center text-slate-700 font-medium">
                    {r.full}
                  </td>
                  <td className="border border-bd-green-200 px-1.5 py-1 text-center font-bold text-bd-green-900">
                    {r.obtained}
                  </td>
                  <td className="border border-bd-green-200 px-1.5 py-1 text-center text-slate-800">
                    {r.pct}
                  </td>
                  <td className="border border-bd-green-200 px-1.5 py-1 text-center font-semibold text-gray-800">
                    {r.gpa}
                  </td>
                  <td className="border border-bd-green-200 px-1.5 py-1 text-center font-bold text-bd-green-900">
                    {r.grade}
                  </td>
                  <td className="border border-bd-green-200 px-1.5 py-1 text-center">
                    <span
                      className={`inline-flex items-center px-1.5 py-0 rounded-full text-xs font-bold border ${
                        r.status === "Pass"
                          ? "bg-bd-green-100 text-bd-green-800 border-bd-green-300"
                          : r.status === "Fail"
                            ? "bg-bd-red-100 text-bd-red-800 border-bd-red-300"
                            : "bg-amber-100 text-amber-950 border-amber-300"
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="border border-bd-green-200 px-2 py-1 text-slate-800 text-xs">
                    {r.remark}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Summary Chips */}
      <div className="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-xs">
        <div className="bg-bd-green-50/80 p-1.5 rounded-md border border-bd-green-200">
          <span className="text-slate-700 font-semibold block text-xs">
            মোট নম্বর
          </span>
          <b className="text-bd-green-900 text-xs">
            {total} / {totalFull}
          </b>
        </div>
        <div className="bg-bd-green-50/80 p-1.5 rounded-md border border-bd-green-200">
          <span className="text-slate-700 font-semibold block text-xs">
            গড় শতকরা
          </span>
          <b className="text-bd-green-900 text-xs">{avg.toFixed(2)}%</b>
        </div>
        <div className="bg-bd-green-50/80 p-1.5 rounded-md border border-bd-green-200">
          <span className="text-slate-700 font-semibold block text-xs">
            সামগ্রিক GPA
          </span>
          <b className="text-bd-green-900 text-xs">{gpa.toFixed(2)}</b>
        </div>
        <div className="bg-bd-green-50/80 p-1.5 rounded-md border border-bd-green-200">
          <span className="text-slate-700 font-semibold block text-xs">
            গ্রেড
          </span>
          <b className="text-bd-green-900 text-xs">{grade}</b>
        </div>
        <div className="bg-bd-green-50/80 p-1.5 rounded-md border border-bd-green-200">
          <span className="text-slate-700 font-semibold block text-xs">
            ফলাফল
          </span>
          <b
            className={`text-xs ${result === "Pass" ? "text-bd-green-800" : "text-bd-red-700"}`}
          >
            {result}
          </b>
        </div>
        <div className="bg-bd-green-50/80 p-1.5 rounded-md border border-bd-green-200">
          <span className="text-slate-700 font-semibold block text-xs">
            পদোন্নতি
          </span>
          <b className="text-bd-green-900 text-xs font-semibold">
            {promotionLabel(result)}
          </b>
        </div>
      </div>

      {/* Performance Meter */}
      <div className="mt-1.5">
        <div className="flex justify-between items-center text-xs text-slate-700 font-semibold mb-0.5">
          <span className="inline-flex items-center gap-1">
            <StarIcon size={12} className="text-amber-600 shrink-0" />
            <span>পারফরম্যান্স মিটার (Performance Meter)</span>
          </span>
          <span className="font-bold text-bd-green-900">{avg.toFixed(1)}%</span>
        </div>
        <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden border border-gray-200">
          <div
            className="h-full bg-gradient-to-r from-bd-green-600 via-gold to-emerald-500 transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(0, avg))}%` }}
          />
        </div>
      </div>

      {/* Co-Scholastic & Discipline Panels (strictly side-by-side) */}
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
        {/* Co-Scholastic Area */}
        <div className="border border-bd-green-200 rounded-lg p-1.5 bg-white">
          <div className="font-heading font-bold text-bd-green-900 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs">
            <StarIcon size={12} className="w-3 h-3 text-amber-600 shrink-0" />
            <span>CO-SCHOLASTIC AREA / সহ-শিক্ষাক্রমিক</span>
          </div>
          <div className="mt-1 space-y-0.5">
            <div className="flex justify-between items-center text-slate-800 text-xs">
              <span>কর্ম ও জীবনমুখী শিক্ষা (Work Education)</span>
              <span className="px-1.5 py-0 rounded bg-bd-green-50 text-bd-green-900 font-semibold border border-bd-green-200 text-xs">
                সন্তোষজনক
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-800 text-xs">
              <span>চারু ও কারুকলা (Art & Craft)</span>
              <span className="px-1.5 py-0 rounded bg-bd-green-50 text-bd-green-900 font-semibold border border-bd-green-200 text-xs">
                সন্তোষজনক
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-800 text-xs">
              <span>শারীরিক ও স্বাস্থ্য শিক্ষা (Health & Sports)</span>
              <span className="px-1.5 py-0 rounded bg-bd-green-50 text-bd-green-900 font-semibold border border-bd-green-200 text-xs">
                সন্তোষজনক
              </span>
            </div>
          </div>
        </div>

        {/* Discipline Area */}
        <div className="border border-bd-green-200 rounded-lg p-1.5 bg-white">
          <div className="font-heading font-bold text-bd-green-900 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs">
            <CheckIcon
              size={12}
              className="w-3 h-3 text-bd-green-700 shrink-0"
            />
            <span>DISCIPLINE & VALUES / শৃঙ্খলা ও মূল্যবোধ</span>
          </div>
          <div className="mt-1 space-y-0.5">
            <div className="flex justify-between items-center text-slate-800 text-xs">
              <span>নিয়মানুবর্তিতা (Regularity & Punctuality)</span>
              <span className="px-1.5 py-0 rounded bg-bd-green-50 text-bd-green-900 font-semibold border border-bd-green-200 text-xs">
                উত্তম
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-800 text-xs">
              <span>আন্তরিকতা ও শিষ্টাচার (Sincerity)</span>
              <span className="px-1.5 py-0 rounded bg-bd-green-50 text-bd-green-900 font-semibold border border-bd-green-200 text-xs">
                উত্তম
              </span>
            </div>
            <div className="flex justify-between items-center text-slate-800 text-xs">
              <span>আচরণ ও মূল্যবোধ (Behaviour & Values)</span>
              <span className="px-1.5 py-0 rounded bg-bd-green-50 text-bd-green-900 font-semibold border border-bd-green-200 text-xs">
                চমৎকার
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* FLN Rubric Skills Section */}
      <div className="mt-2 border border-bd-green-200 rounded-lg p-1.5 bg-white">
        <div className="font-heading font-bold text-bd-green-900 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs">
          <SparklesIcon size={12} className="w-3 h-3 text-amber-600 shrink-0" />
          <span>FLN RUBRIC SKILLS / ফাউন্ডেশনাল লার্সিং রুব্রিক দক্ষতা</span>
        </div>
        <div className="mt-1 overflow-x-auto">
          <table className="w-full text-center border-collapse text-xs">
            <thead className="bg-bd-green-50 border-b border-bd-green-200">
              <tr>
                <th className="px-1 py-1 text-left font-semibold text-slate-700">
                  বিষয় / Subject
                </th>
                <th className="px-1 py-1 font-semibold text-slate-700">
                  পর্যায় / Phase
                </th>
                <th className="px-1 py-1 font-semibold text-slate-700">
                  দক্ষতা / Skill
                </th>
                <th className="px-1 py-1 font-semibold text-slate-700">
                  প্রাপ্ত / Obtained
                </th>
                <th className="px-1 py-1 font-semibold text-slate-700">
                  পূর্ণমান / Max
                </th>
                <th className="px-1 py-1 font-semibold text-slate-700">
                  প września / %
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {[
                { subject: "bangla", label: "বাংলা" },
                { subject: "math", label: "গণিত" },
                { subject: "english", label: "ইংরেজি" },
              ].flatMap((subj) =>
                ["baseline", "midline", "endline"].flatMap((phase) => {
                  const rec = flnRecords.find(
                    (r) =>
                      r.studentId === student.id &&
                      r.subject === subj.subject &&
                      r.phase === phase,
                  );
                  const scores = rec?.scores ?? {};
                  const subjSubtasks =
                    subj.subject === "bangla"
                      ? SUBTASKS_BANGLA
                      : subj.subject === "math"
                        ? SUBTASKS_MATH
                        : SUBTASKS_ENGLISH;
                  return subjSubtasks.map((st) => {
                    const val = scores[st.key];
                    const pct =
                      val != null
                        ? ((val / st.maxScore) * 100).toFixed(0)
                        : "—";
                    const isAtRisk =
                      val != null && (val / st.maxScore) * 100 < 40;
                    return (
                      <tr
                        key={`${subj.subject}-${phase}-${st.key}`}
                        className="hover:bg-gray-50 transition-colors"
                      >
                        <td className="px-1 py-1 text-left text-xs font-medium text-gray-800">
                          {subj.label}
                        </td>
                        <td className="px-1 py-1 text-xs text-slate-600">
                          {phase === "baseline"
                            ? "বেইজলাইন"
                            : phase === "midline"
                              ? "মিডলাইন"
                              : "এন্ডলাইন"}
                        </td>
                        <td className="px-1 py-1 text-left text-xs text-gray-700">
                          {st.label}
                        </td>
                        <td className="px-1 py-1 text-xs font-bold">
                          {val == null ? "—" : val}
                        </td>
                        <td className="px-1 py-1 text-xs text-slate-500">
                          {st.maxScore}
                        </td>
                        <td className="px-1 py-1 text-xs">
                          <span
                            className={`font-semibold ${
                              val == null
                                ? "text-gray-400"
                                : isAtRisk
                                  ? "text-rose-700 font-bold"
                                  : "text-bd-green-700 font-bold"
                            }`}
                          >
                            {val == null ? "—" : `${pct}%`}
                          </span>
                        </td>
                      </tr>
                    );
                  });
                }),
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[10px] text-gray-500 text-center">
          লাল নম্বর → কাটঅফ ৪০% নিচে (অতিরিক্ত tříক্ষণ প্রয়োজন) • সবুজ → কাটঅফ উপরে
        </p>
      </div>

      {/* Grading Scale Legend Table (v9 A4) */}
      <div
        tabIndex={0}
        role="region"
        aria-label="অফিসিয়াল গ্রেড স্কেল নির্দেশিকা"
        className="mt-2 border border-gray-200 rounded-md p-1.5 bg-gray-50/70 text-xs text-slate-700"
      >
        <div className="font-bold text-slate-800 mb-0.5 flex items-center gap-1 text-xs">
          <span>◆</span>
          <span>গ্রেডিং নির্দেশিকা (Official Grade Scale):</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1 text-center font-medium">
          <div className="bg-white p-0.5 rounded border border-gray-200">
            <b className="text-bd-green-900">80-100%:</b> A+ (5.00)
          </div>
          <div className="bg-white p-0.5 rounded border border-gray-200">
            <b className="text-bd-green-900">70-79%:</b> A (4.00)
          </div>
          <div className="bg-white p-0.5 rounded border border-gray-200">
            <b className="text-bd-green-900">60-69%:</b> A- (3.50)
          </div>
          <div className="bg-white p-0.5 rounded border border-gray-200">
            <b className="text-bd-green-900">50-59%:</b> B (3.00)
          </div>
          <div className="bg-white p-0.5 rounded border border-gray-200">
            <b className="text-bd-green-900">40-49%:</b> C (2.00)
          </div>
          <div className="bg-white p-0.5 rounded border border-gray-200">
            <b className="text-bd-green-900">33-39%:</b> D (1.00)
          </div>
          <div className="bg-white p-0.5 rounded border border-gray-200">
            <b className="text-bd-red-700">0-32%:</b> F (0.00)
          </div>
        </div>
      </div>

      {/* Auto Remark */}
      <div className="mt-2 text-xs font-medium border-t border-bd-green-100 pt-1 flex items-center justify-between">
        <div>
          শিক্ষকের মূল্যায়ন ও পর্যবেক্ষণ:{" "}
          <b className="text-bd-green-900">{autoRemark}</b>
        </div>
      </div>

      {/* Signatures */}
      <div className="mt-4 flex justify-between text-xs text-slate-700 font-medium">
        <div className="border-t border-slate-500 pt-1 w-1/4 text-center">
          শ্রেণি শিক্ষক
        </div>
        <div className="border-t border-slate-500 pt-1 w-1/4 text-center font-semibold text-gray-800">
          প্রধান শিক্ষক
        </div>
        <div className="border-t border-slate-500 pt-1 w-1/4 text-center">
          অভিভাবকের স্বাক্ষর
        </div>
      </div>
    </div>
  );
}

export default function ReportCard() {
  const { profile } = useAuth();
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id;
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
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    setTimeout(() => {
      const firstInput =
        waModalRef.current?.querySelector<HTMLElement>("input, button");
      firstInput?.focus();
    }, 50);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showWaModal]);

  const allClasses = useLiveQuery(
    () => db.classes.orderBy("id").toArray(),
    [],
    [] as ClassConfig[],
  );
  const classConfig = useLiveQuery(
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
  const students = useLiveQuery(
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
  const scale = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const school = useLiveQuery(() => db.school.get("school"));
  const flnRecords = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );

  const sorted = useMemo(
    () => [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students],
  );
  const ranks = useMemo(
    () =>
      classConfig && students ? calculateMeritRank(students, classConfig) : {},
    [students, classConfig],
  );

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
    if (selected && selected.id !== studentId) {
      setStudentId(selected.id);
    }
  }, [selected, studentId]);

  // Keep URL in sync (so roster deep-links work and back/forward is sane).
  // Only sync once students query has loaded to prevent wiping initial query parameters.
  useEffect(() => {
    if (!students) return;

    const next = new URLSearchParams();
    next.set("classId", String(classId));
    if (term !== "term1") {
      next.set("term", term);
    }
    if (!batch && selected?.id) {
      next.set("studentId", selected.id);
      if (selected.roll) {
        next.set("roll", String(selected.roll));
      }
    }
    setParams(next, { replace: true });
  }, [students, classId, selected?.id, selected?.roll, batch, term, setParams]);

  // Listen to browser navigation changes in search parameters
  useEffect(() => {
    const nextClass = Number(params.get("classId") || params.get("class"));
    if (nextClass && nextClass !== classId) {
      setClassId(nextClass);
    }
    const nextTerm = params.get("term");
    if (
      nextTerm &&
      (nextTerm === "term1" ||
        nextTerm === "term2" ||
        nextTerm === "term3" ||
        nextTerm === "annual")
    ) {
      if (nextTerm !== term) setTerm(nextTerm);
    }
    const nextStudent = params.get("studentId") || params.get("student");
    if (nextStudent && nextStudent !== studentId) {
      setStudentId(nextStudent);
    }
    const nextRoll = params.get("roll");
    if (nextRoll !== roll) {
      setRoll(nextRoll);
    }
  }, [params]);

  // If the URL carries a classId that no longer exists (deleted class or
  // stale bookmark), fall back to the first available class instead of
  // showing "loading" forever.
  useEffect(() => {
    if (allClasses.length > 0 && !allClasses.some((c) => c.id === classId)) {
      setClassId(allClasses[0].id);
      setStudentId("");
    }
  }, [allClasses, classId]);

  useEffect(() => {
    if (selected) {
      setWaPhone(
        (selected as any).phone || (selected as any).guardianPhone || "",
      );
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

    if (term === "annual") {
      const summary = calculateAnnualSummary(selected, classConfig, scale);
      return generateWhatsAppMessage({
        student: selected,
        termTitle,
        total: summary.weightedAvgPct,
        avgPct: summary.weightedAvgPct,
        gpa: summary.gpa,
        grade: summary.grade,
        merit: ranks[selected.id],
        schoolName: school.name,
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
    });
  }, [selected, classConfig, school, scale, term, ranks]);

  useEffect(() => {
    if (waMessage) {
      setEditableMessage(waMessage);
    }
  }, [waMessage]);

  if (!classConfig || !scale || scale.length === 0 || !school) {
    return <p className="text-gray-500 p-4">লোড হচ্ছে…</p>;
  }

  const visible = batch ? sorted : selected ? [selected] : [];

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
      {/* Controls (hidden when printing) */}
      <div className="no-print space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-bd-green-900 tracking-tight">
            ফলাফল কার্ড
          </h1>
          {/* Term Selector */}
          <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200 text-xs font-semibold">
            <button
              onClick={() => setTerm("term1")}
              className={`px-3 py-1.5 rounded-lg transition-all ${term === "term1" ? "bg-white text-bd-green-900 shadow-sm font-bold" : "text-slate-700 hover:text-slate-900 font-medium"}`}
            >
              ১ম প্রান্তিক
            </button>
            <button
              onClick={() => setTerm("term2")}
              className={`px-3 py-1.5 rounded-lg transition-all ${term === "term2" ? "bg-white text-bd-green-900 shadow-sm font-bold" : "text-slate-700 hover:text-slate-900 font-medium"}`}
            >
              ২য় প্রান্তিক
            </button>
            <button
              onClick={() => setTerm("term3")}
              className={`px-3 py-1.5 rounded-lg transition-all ${term === "term3" ? "bg-white text-bd-green-900 shadow-sm font-bold" : "text-slate-700 hover:text-slate-900 font-medium"}`}
            >
              ৩য় প্রান্তিক
            </button>
            <button
              onClick={() => setTerm("annual")}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition-all ${term === "annual" ? "bg-bd-green-800 text-white shadow-sm font-bold" : "text-slate-700 hover:text-slate-900 font-medium"}`}
            >
              <StarIcon
                size={12}
                className={
                  term === "annual" ? "text-amber-300" : "text-amber-600"
                }
              />
              <span>বার্ষিক সারাংশ</span>
            </button>
          </div>
        </div>

        {/* Class selection pills */}
        <div className="flex flex-wrap gap-1.5">
          {(allClasses.length ? allClasses : []).map((cls) => (
            <button
              key={cls.id}
              onClick={() => setClassId(cls.id)}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all duration-200 ${
                classId === cls.id ? "tab-active" : "tab-inactive"
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>

        {/* Action row */}
        <div className="flex flex-wrap gap-3 items-center justify-between pt-1">
          {!batch && (
            <select
              className="glass-input max-w-xs"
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
          <div className="flex flex-wrap items-center gap-3 ml-auto">
            {!batch && selected && (
              <button
                ref={waTriggerRef}
                type="button"
                onClick={() => setShowWaModal(true)}
                className="btn-secondary flex items-center gap-1.5 text-xs sm:text-sm bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 font-semibold"
              >
                <WhatsAppIcon size={15} className="text-[#25D366]" />
                <span>অভিভাবক বার্তা (WhatsApp)</span>
              </button>
            )}
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={batch}
                onChange={(e) => setBatch(e.target.checked)}
                className="rounded border-bd-green-300 text-bd-green-700 focus:ring-bd-green-500"
              />
              ব্যাচ প্রিন্ট (পুরো ক্লাস)
            </label>
            <button
              className="btn-primary inline-flex items-center gap-1.5"
              onClick={() => window.print()}
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট করুন</span>
            </button>
          </div>
        </div>
        {batch && (
          <p className="text-sm text-slate-700 font-medium">
            ব্যাচ মোড: এই ক্লাসের {sorted.length} জন শিক্ষার্থীর জন্য একটি করে পৃষ্ঠা
            তৈরি হবে ({termLabel})।
          </p>
        )}
      </div>

      {/* WhatsApp Parent Notification Modal — Safe, Validated, Consent-Enforced */}
      {showWaModal && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm no-print">
          <div
            ref={waModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wa-modal-title"
            className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-5 border border-bd-green-100 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <WhatsAppIcon size={18} className="text-[#25D366]" />
                <h3
                  id="wa-modal-title"
                  className="font-heading font-bold text-gray-900 text-base sm:text-lg"
                >
                  অভিভাবক যোগাযোগ (WhatsApp বার্তা)
                </h3>
              </div>
              <button
                onClick={() => {
                  setShowWaModal(false);
                  waTriggerRef.current?.focus();
                }}
                className="text-slate-600 hover:text-slate-900 p-1 rounded-lg transition-colors"
                aria-label="বার্তা উইন্ডো বন্ধ করুন"
              >
                <CloseIcon size={15} />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="wa-phone-input"
                  className="block text-xs font-semibold text-gray-700 mb-1"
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
                    <span className="inline-flex items-center gap-1 text-xs text-bd-green-700 font-medium whitespace-nowrap">
                      <CheckIcon size={11} />
                      <span>সংরক্ষিত নম্বর</span>
                    </span>
                  )}
                </div>

                {/* Validation and Status Feedback */}
                {!waPhone.trim() ? (
                  <p className="text-xs text-amber-900 mt-1 font-medium">
                    ⚠️ কোনো ফোন নম্বর দেওয়া হয়নি — নিচে বার্তা কপি করে অফলাইনে
                    পাঠাতে পারেন।
                  </p>
                ) : !phoneVal.valid ? (
                  <p className="text-xs text-rose-700 mt-1 font-medium">
                    ❌ {phoneVal.error}
                  </p>
                ) : (
                  <p className="text-xs text-emerald-800 mt-1 font-medium">
                    ✓ সঠিক বাংলাদেশি মোবাইল নম্বর
                  </p>
                )}
              </div>

              {/* Masked Number Confirmation */}
              {phoneVal.valid && (
                <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950">
                  <span className="text-slate-700 font-medium block">
                    প্রাপকের নম্বর নিশ্চিতকরণ (Privacy Masked):
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <b className="font-mono text-sm tracking-wider text-emerald-900">
                      {phoneVal.masked}
                    </b>
                    <span className="text-emerald-800 text-xs font-mono">
                      (+{phoneVal.whatsappNumber})
                    </span>
                  </div>
                </div>
              )}

              {/* Recipient Consent Confirmation (Required) */}
              <label
                htmlFor="wa-consent-checkbox"
                className="flex items-start gap-2.5 text-xs text-gray-700 cursor-pointer select-none bg-gray-50 p-2.5 rounded-xl border border-gray-200"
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
                    className="block text-xs font-semibold text-gray-700"
                  >
                    বার্তা প্রিভিউ (সম্পাদনাযোগ্য):
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(editableMessage);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-xs text-bd-green-700 hover:text-bd-green-900 font-semibold"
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
                  className="w-full text-xs font-mono p-3 rounded-xl bg-gray-50 border border-gray-200 text-gray-800 leading-relaxed focus:bg-white focus:border-bd-green-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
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
                  className={`btn-primary text-xs sm:text-sm flex items-center gap-1.5 ${
                    phoneVal.valid && consentChecked && editableMessage.trim()
                      ? "bg-[#25D366] hover:bg-[#20bd5a] text-white border-transparent"
                      : "opacity-50 pointer-events-none bg-gray-300 text-gray-600 border-gray-300 cursor-not-allowed"
                  }`}
                >
                  <WhatsAppIcon size={14} />
                  <span>WhatsApp এ পাঠান</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-5 space-y-6">
        {visible.map((s) => (
          <ReportCardView
            key={s.id}
            student={s}
            classConfig={classConfig}
            scale={scale}
            school={school as School}
            rank={ranks[s.id]}
            term={term}
            flnRecords={flnRecords ?? []}
          />
        ))}
        {visible.length === 0 && (
          <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white p-10 text-center shadow-xs">
            <p className="font-heading font-semibold text-gray-900 text-lg">
              এই ক্লাসে কোনো শিক্ষার্থী নেই
            </p>
            <p className="text-sm text-gray-500 mt-1">
              শিক্ষার্থী যোগ করতে শ্রেণি তালিকায় যান অথবা অন্য ক্লাস নির্বাচন করুন
            </p>
            <div className="mt-4 flex flex-wrap gap-3 justify-center">
              <Link
                to={`/app/roster?classId=${classId}`}
                className="btn-primary inline-flex items-center gap-1.5 text-sm"
              >
                <span>শ্রেণি তালিকায় শিক্ষার্থী যোগ করুন →</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
