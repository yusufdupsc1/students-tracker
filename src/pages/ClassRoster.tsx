import { useState, useMemo, useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import {
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  calculateMeritRank,
  calculateAnnualSummary,
  calculateAnnualMeritRank,
  getStudentTermMarks,
  passThreshold,
  getActiveSubjects,
} from "../lib/calculations";
import { useSearchParams, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import type { Student, ClassConfig, GradingScaleRow, TermKey } from "../types";
import { CLASS_NAMES } from "../lib/classes";
import { SCHOOL_ID } from "../lib/schoolScope";
import { useToast } from "../components/Toast";
import {
  StudentFormModal,
  emptyForm,
  studentToForm,
  type FormState,
} from "../components/StudentFormModal";
import {
  UserPlusIcon,
  ReportCardIcon,
  ProgressIcon,
  ArrowRightIcon,
} from "../components/Icons";

const RESULT_STYLE: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "bg-bd-green-100 text-bd-green-800 border-bd-green-300",
  Fail: "bg-bd-red-100 text-bd-red-800 border-bd-red-300",
  Incomplete: "bg-amber-100 text-amber-950 border-amber-300 font-bold",
};
const RESULT_LABEL: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "উত্তীর্ণ",
  Fail: "অনুত্তীর্ণ",
  Incomplete: "অসম্পূর্ণ",
};

const TERM_TABS: { k: TermKey | "annual"; label: string; isAnnual?: boolean }[] = [
  { k: "term1", label: "১ম প্রান্তিক" },
  { k: "term2", label: "২য় প্রান্তিক" },
  { k: "term3", label: "৩য় প্রান্তিক" },
  { k: "annual", label: "বার্ষিক সমন্বিত সারাংশ", isAnnual: true },
];

function ResultBadge({ result }: { result: "Pass" | "Fail" | "Incomplete" }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${RESULT_STYLE[result]}`}
    >
      {RESULT_LABEL[result]}
    </span>
  );
}

export default function ClassRoster() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id;
  const [params, setParams] = useSearchParams();
  const [classId, setClassId] = useState(
    () => Number(params.get("classId") || params.get("class")) || 1,
  );
  const [term, setTerm] = useState<TermKey | "annual">(() => {
    const rawTerm = params.get("term");
    return rawTerm === "term1" ||
      rawTerm === "term2" ||
      rawTerm === "term3" ||
      rawTerm === "annual"
      ? rawTerm
      : "term1";
  });
  const [modal, setModal] = useState<FormState | null>(null);
  const [error, setError] = useState("");
  const { show } = useToast();

  useEffect(() => {
    setParams({ classId: String(classId), term }, { replace: true });
  }, [classId, term, setParams]);

  useEffect(() => {
    const nextClass = Number(params.get("classId") || params.get("class"));
    if (nextClass && nextClass !== classId) {
      setClassId(nextClass);
    }
    const nextTerm = params.get("term") as (TermKey | "annual") | null;
    if (
      nextTerm &&
      (nextTerm === "term1" ||
        nextTerm === "term2" ||
        nextTerm === "term3" ||
        nextTerm === "annual") &&
      nextTerm !== term
    ) {
      setTerm(nextTerm);
    }
  }, [params, classId, term]);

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
  // For modal: if user changes class inside modal, show that class's subjects
  const modalClassId = modal?.classId ?? classId;
  const modalClassConfig = useLiveQuery(
    () =>
      schoolId
        ? db.classes
            .where("schoolId")
            .equals(schoolId)
            .and((c) => c.id === modalClassId)
            .first()
        : db.classes.get(modalClassId),
    [schoolId, modalClassId],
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

  const active = useMemo<{ name: string; fullMarks: number }[]>(() => {
    const cfg = modal ? (modalClassConfig ?? classConfig) : classConfig;
    return cfg ? getActiveSubjects(cfg) : [];
  }, [classConfig, modalClassConfig, modal]);

  const sorted = useMemo(
    () => [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students],
  );

  // Guard against stale ?classId= deep links (deleted class / bad bookmark).
  useEffect(() => {
    if (allClasses.length > 0 && !allClasses.some((c) => c.id === classId)) {
      setClassId(allClasses[0].id);
    }
  }, [allClasses, classId]);

  const ranks = useMemo(() => {
    if (!classConfig || !students) return {};
    if (term === "annual") return {};
    return calculateMeritRank(students, classConfig, term);
  }, [students, classConfig, term]);

  const annualRanks = useMemo(() => {
    if (!classConfig || !students || !scale || scale.length === 0) return {};
    return calculateAnnualMeritRank(
      students,
      classConfig,
      scale,
      school?.termWeights,
    );
  }, [students, classConfig, scale, school]);

  const threshold = scale && scale.length ? passThreshold(scale) : 33;
  const scaleRows: GradingScaleRow[] = scale ?? [];

  function openAdd() {
    setError("");
    setModal(emptyForm(classId, active));
  }

  function openEdit(s: Student) {
    setError("");
    setModal(studentToForm(s, active, term === "annual" ? "term1" : term));
  }

  async function handleSave() {
    if (!modal) return;
    const targetClassId = modal.classId;
    // Need to get active subjects for target class (might be different than current tab if user changed dropdown)
    const targetConfig = await db.classes.get(targetClassId);
    const targetActive = targetConfig
      ? getActiveSubjects(targetConfig)
      : active;
    const rollNum = Number(modal.roll);
    if (!Number.isInteger(rollNum) || rollNum < 1) {
      setError("রোল সঠিক নয় (১ বা তার বেশি হতে হবে)");
      return;
    }
    if (!modal.name.trim()) {
      setError("নাম আবশ্যক");
      return;
    }
    const attendanceRaw = modal.attendance.trim();
    const attendance = attendanceRaw === "" ? undefined : Number(attendanceRaw);
    if (
      attendance != null &&
      (!Number.isFinite(attendance) || attendance < 0 || attendance > 100)
    ) {
      setError("উপস্থিতি ০–১০০ এর মধ্যে হতে হবে");
      return;
    }

    const marks: Record<string, number | null> = {};
    for (const s of targetActive) {
      const raw = modal.marks[s.name]?.trim() ?? "";
      if (raw === "") {
        marks[s.name] = null;
      } else {
        const n = Number(raw);
        if (!Number.isFinite(n)) {
          setError(`${s.name}: নম্বর সঠিক নয়`);
          return;
        }
        if (n < 0) {
          setError(`${s.name}: নম্বর ০-এর কম হতে পারবে না`);
          return;
        }
        if (n > s.fullMarks) {
          setError(
            `${s.name}: নম্বর পূর্ণমান ${s.fullMarks}-এর বেশি হতে পারবে না`,
          );
          return;
        }
        marks[s.name] = n;
      }
    }

    const id = `${targetClassId}_${rollNum}`;
    // Explicit duplicate-roll guard: the id is derived from class+roll, so a
    // blind `put` would SILENTLY OVERWRITE another student instead of raising
    // ConstraintError. Never rely on the unique index alone here.
    const clash = await db.students.get(id);
    if (clash && clash.id !== modal.id) {
      setError(
        `রোল ${rollNum} ইতিমধ্যে ব্যবহৃত (ক্লাস ${CLASS_NAMES[targetClassId] ?? targetClassId})`,
      );
      return;
    }
    const currentTerm: TermKey = term === "annual" ? "term1" : term;
    const existing = await db.students.get(id);
    const existingTermMarks = existing?.termMarks ?? {
      term1: existing?.marks ?? {},
      term2: {},
      term3: {},
    };
    const updatedTermMarks = {
      ...existingTermMarks,
      [currentTerm]: marks,
    };

    const student: Student = {
      schoolId: SCHOOL_ID,
      id,
      classId: targetClassId,
      roll: rollNum,
      name: modal.name.trim(),
      guardian: modal.guardian.trim() || undefined,
      village: modal.village.trim() || undefined,
      attendance,
      marks: currentTerm === "term1" ? marks : (existing?.marks ?? marks),
      termMarks: updatedTermMarks,
      section: modal.section.trim() || undefined,
      gender: (modal.gender as Student["gender"]) || undefined,
      dob: modal.dob.trim() || undefined,
      phone: modal.phone.trim() || undefined,
      bloodGroup: modal.bloodGroup.trim() || undefined,
      religion: modal.religion.trim() || undefined,
      address: modal.address.trim() || undefined,
    };

    try {
      await db.transaction("rw", db.students, db.mtrRecords, async () => {
        if (modal.id && modal.id !== id) {
          await db.students.delete(modal.id);
          // Roll/class changed → move the MTR record to the new id
          const oldMtr = await db.mtrRecords
            .where("studentId")
            .equals(modal.id)
            .first();
          if (oldMtr) {
            await db.mtrRecords.delete(oldMtr.id);
            await db.mtrRecords.put({
              ...oldMtr,
              id,
              studentId: id,
              classId: targetClassId,
              roll: rollNum,
            });
          }
        }
        await db.students.put(student);
      });
      setModal(null);
      setError("");
      show(
        modal.id
          ? "শিক্ষার্থীর তথ্য হালনাগাদ হয়েছে ✓"
          : "নতুন শিক্ষার্থী যোগ হয়েছে ✓",
        "success",
      );
      if (targetClassId !== classId) setClassId(targetClassId);
    } catch (e) {
      if (e instanceof Error && e.name === "ConstraintError") {
        setError(
          `রোল ${rollNum} ইতিমধ্যে ব্যবহৃত (ক্লাস ${CLASS_NAMES[targetClassId]})`,
        );
      } else {
        setError("সংরক্ষণে সমস্যা হয়েছে");
      }
    }
  }

  async function handleDelete(s: Student) {
    if (!window.confirm(`রোল ${s.roll} — ${s.name} মুছে ফেলবেন?`)) return;
    await db.transaction("rw", db.students, db.mtrRecords, async () => {
      await db.students.delete(s.id);
      await db.mtrRecords.where("studentId").equals(s.id).delete();
    });
    show("শিক্ষার্থী মুছে ফেলা হয়েছে", "info");
  }

  function subjectCell(
    s: { name: string; fullMarks: number },
    mark: number | null,
  ) {
    if (mark == null) return <span className="text-gray-400">—</span>;
    const pct = (mark / s.fullMarks) * 100;
    const low = pct < threshold;
    return (
      <span
        className={low ? "text-bd-red-600 font-semibold" : ""}
        title={`${pct.toFixed(1)}%`}
      >
        {mark}
      </span>
    );
  }

  if (!classConfig || !scale || scale.length === 0) {
    return <p className="text-slate-700 font-medium p-4">লোড হচ্ছে…</p>;
  }

  return (
    <section>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-heading font-bold text-bd-green-900">
            শ্রেণি তালিকা ও নম্বর ব্যবস্থাপনা
          </h1>
          <p className="text-xs text-slate-700 font-medium mt-0.5">
            ১ম, ২য়, ৩য় প্রান্তিক নম্বর ও ৩ প্রান্তিকের সমন্বিত বার্ষিক ফলাফল
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/app/report-card?classId=${classId}&term=${term}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-gray-300 text-slate-800 hover:bg-slate-50 shadow-xs transition-all"
          >
            <ReportCardIcon size={14} className="text-bd-green-800" />
            <span>সনদপত্র প্রিন্ট দেখুন</span>
            <ArrowRightIcon size={12} className="text-slate-600" />
          </Link>
        </div>
      </div>

      {/* Class tabs — dynamic (1-12 + custom) */}
      <div className="flex flex-wrap gap-2 mb-3">
        {(allClasses.length ? allClasses : []).map((cls) => (
          <button
            key={cls.id}
            onClick={() => {
              setClassId(cls.id);
              setModal(null);
              setError("");
            }}
            className={`px-3 py-2 rounded-lg text-sm border transition-all ${
              classId === cls.id ? "tab-active" : "tab-inactive"
            }`}
          >
            {cls.name}
          </button>
        ))}
      </div>

      {/* Term Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 mb-4 bg-gray-100/80 p-1 rounded-xl border border-gray-200/80 w-fit">
        {TERM_TABS.map((t) => (
          <button
            key={t.k}
            onClick={() => setTerm(t.k)}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              term === t.k
                ? "bg-bd-green-800 text-white shadow-xs"
                : "text-slate-700 hover:text-slate-900 hover:bg-white/60"
            }`}
          >
            {t.isAnnual && (
              <ProgressIcon
                size={13}
                className={
                  term === t.k ? "text-emerald-300" : "text-emerald-700"
                }
              />
            )}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-700 font-medium">
          মোট শিক্ষার্থী: {sorted.length} | পাসের সীমা: {threshold}% |{" "}
          <span className="text-bd-green-700 font-bold">
            {term === "annual"
              ? "বার্ষিক ওজন: ৩৪% + ৩৩% + ৩৩%"
              : `${term === "term1" ? "১ম" : term === "term2" ? "২য়" : "৩য়"} প্রান্তিক নম্বর তালিকা`}
          </span>
        </p>
        <button
          onClick={openAdd}
          className="btn-primary inline-flex items-center gap-1.5"
        >
          <UserPlusIcon size={15} />
          <span>নতুন শিক্ষার্থী</span>
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="glass-card-subtle p-8 text-center border-dashed">
          <p className="text-slate-800 font-medium">
            এই ক্লাসে এখনও কোনো শিক্ষার্থী যোগ করা হয়নি।
          </p>
          <p className="text-xs text-slate-600 font-medium mt-1">
            ম্যানুয়াল যোগ করুন বা Import পেজ থেকে .xlsx/.csv/.json ইমপোর্ট করুন
          </p>
          <button
            onClick={openAdd}
            className="btn-secondary mt-3 inline-flex items-center gap-1.5"
          >
            <UserPlusIcon size={15} />
            <span>প্রথম শিক্ষার্থী যোগ করুন</span>
          </button>
        </div>
      ) : term === "annual" ? (
        /* Annual Consolidated Summary Table (Sheet বার্ষিক প্রথম) */
        <div
          tabIndex={0}
          role="region"
          aria-label="বার্ষিক সমন্বিত ফলাফল সারসংক্ষেপ টেবিল"
          className="overflow-x-auto rounded-xl border border-bd-green-200 bg-white/90 shadow-soft"
        >
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">বার্ষিক সমন্বিত ফলাফল সারসংক্ষেপ</caption>
            <thead>
              <tr className="bg-gradient-to-r from-bd-green-900 to-bd-green-800 text-white text-xs">
                <th className="px-3 py-3 text-left font-bold">রোল</th>
                <th className="px-3 py-3 text-left font-bold">শিক্ষার্থীর নাম</th>
                <th className="px-3 py-3 text-center">১ম প্রান্তিক %</th>
                <th className="px-3 py-3 text-center">২য় প্রান্তিক %</th>
                <th className="px-3 py-3 text-center">৩য় প্রান্তিক %</th>
                <th className="px-3 py-3 text-center font-bold bg-bd-green-800/80">
                  ওজনযুক্ত গড় %
                </th>
                <th className="px-3 py-3 text-center font-bold">মেধাক্রম</th>
                <th className="px-3 py-3 text-center">GPA</th>
                <th className="px-3 py-3 text-center">গ্রেড</th>
                <th className="px-3 py-3 text-center">বার্ষিক ফলাফল</th>
                <th className="no-print px-3 py-3 text-right">পদক্ষেপ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sorted.map((s) => {
                const ann = calculateAnnualSummary(
                  s,
                  classConfig as ClassConfig,
                  scaleRows,
                  school?.termWeights,
                );
                return (
                  <tr
                    key={s.id}
                    className="hover:bg-bd-green-50/40 transition-colors"
                  >
                    <td className="px-3 py-2.5 font-bold text-gray-900">
                      {s.roll}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-gray-900">
                      {s.name}
                    </td>
                    <td className="px-3 py-2.5 text-center text-gray-700">
                      {ann.term1Pct != null
                        ? `${ann.term1Pct.toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center text-gray-700">
                      {ann.term2Pct != null
                        ? `${ann.term2Pct.toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center text-gray-700">
                      {ann.term3Pct != null
                        ? `${ann.term3Pct.toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold text-bd-green-900 bg-emerald-50/40">
                      {ann.weightedAvgPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold text-gray-900">
                      {annualRanks[s.id] ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center font-semibold text-gray-800">
                      {ann.gpa.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold text-gray-900">
                      {ann.grade}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <ResultBadge result={ann.result} />
                    </td>
                    <td className="no-print px-3 py-2.5 text-right whitespace-nowrap">
                      <Link
                        to={`/app/report-card?classId=${classId}&roll=${s.roll}&term=annual`}
                        className="text-xs font-semibold text-bd-green-800 hover:underline mr-3"
                      >
                        বার্ষিক সনদ →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div
            tabIndex={0}
            role="region"
            aria-label="শ্রেণির সকল শিক্ষার্থীর নম্বর ও ফলাফল টেবিল"
            className="hidden md:block overflow-x-auto rounded-xl border border-bd-green-100 bg-white/80 shadow-soft"
          >
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">
                শ্রেণির সকল শিক্ষার্থীর নম্বর ও ফলাফল
              </caption>
              <thead>
                <tr className="bg-gradient-to-r from-bd-green-800 to-bd-green-700 text-white">
                  <th className="px-3 py-2 text-left">রোল</th>
                  <th className="px-3 py-2 text-left">নাম</th>
                  <th className="px-3 py-2 text-center">মেধা</th>
                  {active.map((s) => (
                    <th key={s.name} className="px-3 py-2 text-center">
                      {s.name}
                      <span className="block text-xs font-medium text-emerald-100">
                        / {s.fullMarks}
                      </span>
                    </th>
                  ))}
                  <th className="px-3 py-2 text-center">মোট</th>
                  <th className="px-3 py-2 text-center">গড়%</th>
                  <th className="px-3 py-2 text-center">GPA</th>
                  <th className="px-3 py-2 text-center">গ্রেড</th>
                  <th className="px-3 py-2 text-center">ফলাফল</th>
                  <th className="no-print px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((s) => {
                  const studentMarks = getStudentTermMarks(s, term as TermKey);
                  const total = calculateTotal(
                    s,
                    classConfig as ClassConfig,
                    term as TermKey,
                  );
                  const avg = calculateAverage(
                    s,
                    classConfig as ClassConfig,
                    term as TermKey,
                  );
                  const { gpa, grade } = lookupGpaAndGrade(avg, scaleRows);
                  const result = calculateResult(
                    s,
                    classConfig as ClassConfig,
                    scaleRows,
                    term as TermKey,
                  );
                  return (
                    <tr
                      key={s.id}
                      className="border-t border-bd-green-100 hover:bg-bd-green-50/40 transition-colors duration-150"
                    >
                      <td className="px-3 py-2 font-medium">{s.roll}</td>
                      <td className="px-3 py-2">{s.name}</td>
                      <td className="px-3 py-2 text-center">
                        {ranks[s.id] ?? "—"}
                      </td>
                      {active.map((sub) => (
                        <td key={sub.name} className="px-3 py-2 text-center">
                          {subjectCell(sub, studentMarks[sub.name] ?? null)}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-center font-semibold">
                        {total}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {avg.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {gpa.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-center font-semibold">
                        {grade}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <ResultBadge result={result} />
                      </td>
                      <td className="no-print px-3 py-2 text-right whitespace-nowrap">
                        <button
                          onClick={() => openEdit(s)}
                          className="text-bd-green-700 text-xs font-semibold mr-2 hover:text-bd-green-900 transition-colors duration-200"
                        >
                          সম্পাদনা
                        </button>
                        <button
                          onClick={() => handleDelete(s)}
                          className="text-bd-red-600 text-xs font-semibold hover:text-bd-red-800 transition-colors duration-200"
                        >
                          মুছুন
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            {sorted.map((s) => {
              const studentMarks = getStudentTermMarks(s, term as TermKey);
              const total = calculateTotal(
                s,
                classConfig as ClassConfig,
                term as TermKey,
              );
              const avg = calculateAverage(
                s,
                classConfig as ClassConfig,
                term as TermKey,
              );
              const { gpa, grade } = lookupGpaAndGrade(avg, scaleRows);
              const result = calculateResult(
                s,
                classConfig as ClassConfig,
                scaleRows,
                term as TermKey,
              );
              return (
                <div
                  key={s.id}
                  className="glass-card p-4 hover:shadow-soft-lg transition-all duration-200"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-heading font-semibold">
                        রোল {s.roll} — {s.name}
                      </div>
                      <div className="text-xs text-slate-700 font-medium mt-0.5">
                        মেধা স্থান: {ranks[s.id] ?? "—"} | উপস্থিতি:{" "}
                        {s.attendance != null ? s.attendance + "%" : "—"}
                      </div>
                    </div>
                    <ResultBadge result={result} />
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                    {active.map((sub) => {
                      const m = studentMarks[sub.name] ?? null;
                      const low =
                        m != null && (m / sub.fullMarks) * 100 < threshold;
                      return (
                        <div
                          key={sub.name}
                          className={`rounded-lg border px-1 py-2 ${
                            low
                              ? "border-bd-red-300 bg-bd-red-50"
                              : "border-bd-green-200 bg-bd-green-50/30"
                          }`}
                        >
                          <div className="text-xs text-slate-700 font-medium truncate">
                            {sub.name}
                          </div>
                          <div
                            className={`text-base font-heading font-bold ${
                              m == null
                                ? "text-slate-500"
                                : low
                                  ? "text-rose-700"
                                  : "text-gray-900"
                            }`}
                          >
                            {m == null ? "—" : m}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
                    <span>
                      মোট: <span className="text-bd-green-700">{total}</span>
                    </span>
                    <span>
                      গড়:{" "}
                      <span className="text-bd-green-700">
                        {avg.toFixed(2)}%
                      </span>
                    </span>
                    <span>
                      GPA:{" "}
                      <span className="text-bd-green-700">
                        {gpa.toFixed(2)}
                      </span>
                    </span>
                    <span>
                      গ্রেড: <span className="text-bd-green-700">{grade}</span>
                    </span>
                  </div>

                  <div className="no-print mt-3 flex gap-2">
                    <button
                      onClick={() => openEdit(s)}
                      className="flex-1 rounded-lg border border-bd-green-700 text-bd-green-700 py-2.5 text-sm font-semibold hover:bg-bd-green-50 transition-all duration-200"
                    >
                      সম্পাদনা
                    </button>
                    <button
                      onClick={() => handleDelete(s)}
                      className="flex-1 rounded-lg border border-bd-red-300 text-bd-red-700 py-2.5 text-sm font-semibold hover:bg-bd-red-50 transition-all duration-200"
                    >
                      মুছুন
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {modal && (
        <StudentFormModal
          form={modal}
          setForm={setModal}
          active={active}
          onClose={() => {
            setModal(null);
            setError("");
          }}
          onSave={handleSave}
          error={error}
          classNames={CLASS_NAMES}
        />
      )}
    </section>
  );
}
