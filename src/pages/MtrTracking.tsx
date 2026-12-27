import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import "../print.css";
import { useLiveQuery } from "dexie-react-hooks";
import { Link } from "react-router-dom";
import { db } from "../db/schema";
import { DEFAULT_SCHOOL } from "../db/seed";
import { useDebouncedCallback } from "../hooks/useDebouncedCallback";
import { useDbFallbackTimeout } from "../hooks/useDbFallbackTimeout";
import { useAuth } from "../contexts/AuthContext";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import { saveMtrBatchAuthorized } from "../services";
import { SCHOOL_ID } from "../lib/schoolScope";
import { toBn } from "../lib/numerals";
import { setupBeforeUnloadWarning } from "../lib/spreadsheet";
import type {
  Student,
  MTRRecord,
  MTRSkillStatus,
  School,
  ClassConfig,
} from "../types";
import {
  SkillGapIcon,
  DataEntryIcon,
  PrinterIcon,
  CheckIcon,
} from "../components/atoms";

type SkillKey = "banglaReading" | "mathFourRules" | "englishReading";
const SKILLS: { key: SkillKey; label: string }[] = [
  { key: "banglaReading", label: "বাংলা সাবলীল পঠন" },
  { key: "mathFourRules", label: "গণিত চার নিয়ম দক্ষতা" },
  { key: "englishReading", label: "English সাবলীল পঠন" },
];

// Government MTR official form: one row per (class, subject) pair across all primary classes.
const OFFICIAL_ROWS: { classId: number; skill: SkillKey; label: string }[] = [
  { classId: 1, skill: "banglaReading", label: "১ম শ্রেণি (বাংলা পঠন)" },
  { classId: 1, skill: "mathFourRules", label: "১ম শ্রেণি (গণিত চার নিয়ম)" },
  { classId: 2, skill: "banglaReading", label: "২য় শ্রেণি (বাংলা পঠন)" },
  { classId: 2, skill: "mathFourRules", label: "২য় শ্রেণি (গণিত চার নিয়ম)" },
  { classId: 3, skill: "banglaReading", label: "৩য় শ্রেণি (বাংলা পঠন)" },
  { classId: 3, skill: "mathFourRules", label: "৩য় শ্রেণি (গণিত চার নিয়ম)" },
  { classId: 4, skill: "banglaReading", label: "৪র্থ শ্রেণি (বাংলা পঠন)" },
  { classId: 4, skill: "mathFourRules", label: "৪র্থ শ্রেণি (গণিত চার নিয়ম)" },
  { classId: 5, skill: "banglaReading", label: "৫ম শ্রেণি (বাংলা পঠন)" },
  { classId: 5, skill: "mathFourRules", label: "৫ম শ্রেণি (গণিত চার নিয়ম)" },
  {
    classId: 5,
    skill: "englishReading",
    label: "৫ম শ্রেণি (English সাবলীল পঠন)",
  },
];

const FLN_PHASES: { p: "baseline" | "midline" | "endline"; label: string }[] = [
  { p: "baseline", label: "১ম / Baseline" },
  { p: "midline", label: "২য় / Midline" },
  { p: "endline", label: "৩য় / Endline" },
];

function defaultRecord(
  s: Student,
  phase: "baseline" | "midline" | "endline" = "baseline",
): MTRRecord {
  return {
    schoolId: SCHOOL_ID,
    id: `${s.classId}_${s.roll}_${phase}`,
    studentId: s.id,
    classId: s.classId,
    roll: s.roll,
    phase,
    banglaReading: "unassessed",
    mathFourRules: "unassessed",
    englishReading: "unassessed",
  };
}

function TriState({
  value,
  onChange,
  skillLabel,
}: {
  value: MTRSkillStatus;
  onChange: (v: MTRSkillStatus) => void;
  skillLabel: string;
}) {
  const opts: {
    v: MTRSkillStatus;
    label: string;
    title: string;
    active: string;
  }[] = [
    {
      v: "unassessed",
      label: "—",
      title: "মূল্যায়ন হয়নি",
      active:
        "bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold shadow-xs ring-1 ring-slate-300/80 dark:ring-slate-500/70",
    },
    {
      v: "yes",
      label: "হ্যাঁ",
      title: "সক্ষম",
      active:
        "bg-bd-green-700 dark:bg-emerald-600 text-white font-bold shadow-xs ring-1 ring-bd-green-800/40 dark:ring-emerald-400/40",
    },
    {
      v: "no",
      label: "না",
      title: "অক্ষম / সহায়তা প্রয়োজন",
      active:
        "bg-bd-red-600 dark:bg-rose-600 text-white font-bold shadow-xs ring-1 ring-rose-700/40 dark:ring-rose-400/40",
    },
  ];
  return (
    <div
      role="group"
      aria-label={skillLabel}
      className="grid grid-cols-3 gap-1 w-full sm:w-44 md:w-full xl:w-44 shrink-0 rounded-xl p-1 bg-slate-100/90 dark:bg-slate-950/75 border border-slate-200/90 dark:border-slate-700/80"
    >
      {opts.map((o) => {
        const selected = value === o.v;
        return (
          <button
            key={o.v}
            type="button"
            aria-pressed={selected}
            title={o.title}
            onClick={() => onChange(o.v)}
            className={`min-h-9 px-2 py-1.5 rounded-lg text-xs sm:text-sm leading-snug inline-flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bd-green-600 ${
              selected
                ? o.active
                : "bg-transparent text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function MTRTracking() {
  const { profile, actor } = useAuth();
  const verifiedActor = resolveVerifiedActor(actor, profile);
  const schoolId =
    verifiedActor?.scope.schoolId || profile?.school?.id || profile?.school_id;
  const [tab, setTab] = useState<"entry" | "summary" | "official">("entry");
  const [classId, setClassId] = useState(1);
  const [phase, setPhase] = useState<"baseline" | "midline" | "endline">(
    "baseline",
  );
  const allClasses = useLiveQuery(
    () => db.classes.orderBy("id").toArray(),
    [],
    [] as ClassConfig[],
  );
  const [saveState, setSaveState] = useState<
    "idle" | "dirty" | "saving" | "saved" | "error"
  >("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const isMounted = useRef(true);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const pendingDirtyRef = useRef(
    new Map<
      string,
      {
        student: Student;
        phase: "baseline" | "midline" | "endline";
        patch: Partial<Pick<MTRRecord, SkillKey>>;
      }
    >(),
  );
  const [dirtyCount, setDirtyCount] = useState(0);

  const studentsAll = useLiveQuery(
    () =>
      schoolId
        ? db.students.where("schoolId").equals(schoolId).toArray()
        : db.students.toArray(),
    [schoolId],
  );
  const mtrAll = useLiveQuery(
    () =>
      schoolId
        ? db.mtrRecords.where("schoolId").equals(schoolId).toArray()
        : db.mtrRecords.toArray(),
    [schoolId],
  );
  const dbTimedOut = useDbFallbackTimeout(2500);
  const schoolRaw = useLiveQuery(() => db.school.get("school"), [schoolId]);
  const school = schoolRaw ?? (dbTimedOut ? DEFAULT_SCHOOL : undefined);

  const [entryFilter, setEntryFilter] = useState<
    "all" | "pending" | "mastered" | "needs_care"
  >("all");
  const [entrySearch, setEntrySearch] = useState("");

  // Per-class data for the entry view, sorted numerically by roll.
  const studentsInClass = useMemo(
    () =>
      (studentsAll ?? [])
        .filter((s) => s.classId === classId)
        .sort((a, b) => a.roll - b.roll),
    [studentsAll, classId],
  );
  const mtrInClass = useMemo(
    () => (mtrAll ?? []).filter((r) => r.classId === classId),
    [mtrAll, classId],
  );

  // Local editable mirror (snappy UI), re-synced on class or phase change.
  const [records, setRecords] = useState<Record<string, MTRRecord>>({});
  const lastClass = useRef<string>("");
  useEffect(() => {
    if (!studentsInClass || !mtrInClass) return;
    const rosterKey = studentsInClass.map((s) => s.id).join(",");
    const savedKey = mtrInClass
      .filter((r) => r.phase === phase || (!r.phase && phase === "baseline"))
      .map(
        (r) =>
          `${r.studentId}:${r.banglaReading},${r.mathFourRules},${r.englishReading}`,
      )
      .join("|");
    const fingerprint = `${classId}#${phase}#${rosterKey}#${savedKey}`;
    if (lastClass.current !== fingerprint) {
      const map: Record<string, MTRRecord> = {};
      for (const s of studentsInClass) {
        const existing = mtrInClass.find(
          (r) =>
            r.studentId === s.id &&
            (r.phase === phase || (!r.phase && phase === "baseline")),
        );
        map[s.id] = existing ?? defaultRecord(s, phase);
      }
      setRecords(map);
      lastClass.current = fingerprint;
    }
  }, [studentsInClass, mtrInClass, classId, phase]);

  const flushPendingMtr = useCallback(async () => {
    if (pendingDirtyRef.current.size === 0) return;
    const entries = Array.from(pendingDirtyRef.current.entries());
    pendingDirtyRef.current.clear();

    if (isMounted.current) {
      setDirtyCount(0);
      setSaveState("saving");
      setSaveError(null);
    }

    try {
      if (!verifiedActor) {
        throw new Error("সংরক্ষণের জন্য লগইন প্রয়োজন");
      }
      const existingById = new Map((mtrAll ?? []).map((r) => [r.id, r]));
      const updates: Array<
        MTRRecord & { expectedVersion?: number | undefined }
      > = [];
      for (const [recId, { student, phase: recPhase, patch }] of entries) {
        const existing = existingById.get(recId);
        const base = existing ?? defaultRecord(student, recPhase);
        updates.push({
          ...base,
          ...patch,
          id: recId,
          phase: recPhase,
          schoolId: existing?.schoolId ?? verifiedActor.scope.schoolId,
          expectedVersion: existing?.version,
        });
      }
      await saveMtrBatchAuthorized(verifiedActor, classId, updates);

      if (isMounted.current) {
        setSaveState("saved");
        if (savedTimerRef.current !== undefined) {
          clearTimeout(savedTimerRef.current);
        }
        savedTimerRef.current = setTimeout(() => {
          if (isMounted.current) setSaveState("idle");
        }, 1500);
      }
    } catch (err) {
      // Re-queue uncommitted dirty entries on error so no user input is dropped
      for (const [k, v] of entries) {
        const cur = pendingDirtyRef.current.get(k);
        pendingDirtyRef.current.set(
          k,
          cur ? { ...v, patch: { ...v.patch, ...cur.patch } } : v,
        );
      }
      if (isMounted.current) {
        setDirtyCount(pendingDirtyRef.current.size);
        setSaveState("error");
        setSaveError(err instanceof Error ? err.message : "সংরক্ষণে ত্রুটি");
      }
    }
  }, [classId, mtrAll, verifiedActor]);

  const saveRecords = useDebouncedCallback(() => {
    void flushPendingMtr();
  }, 500);

  const setSkill = (studentId: string, key: SkillKey, val: MTRSkillStatus) => {
    const student = studentsInClass.find((s) => s.id === studentId);
    if (!student) return;
    const prev = records[studentId] || defaultRecord(student, phase);
    const recId = `${student.classId}_${student.roll}_${phase}`;
    const updated: MTRRecord = {
      ...prev,
      id: recId,
      phase,
      [key]: val,
    };
    const next = { ...records, [studentId]: updated };
    setRecords(next);

    const existingPending = pendingDirtyRef.current.get(recId);
    pendingDirtyRef.current.set(recId, {
      student,
      phase,
      patch: { ...(existingPending?.patch ?? {}), [key]: val },
    });
    setDirtyCount(pendingDirtyRef.current.size);
    setSaveState("dirty");
    setSaveError(null);
    saveRecords();
  };

  const setAllSkills = (studentId: string, val: MTRSkillStatus) => {
    const student = studentsInClass.find((s) => s.id === studentId);
    if (!student) return;
    const prev = records[studentId] || defaultRecord(student, phase);
    const recId = `${student.classId}_${student.roll}_${phase}`;
    const patch: Partial<Pick<MTRRecord, SkillKey>> = {
      banglaReading: val,
      mathFourRules: val,
      englishReading: val,
    };
    const updated: MTRRecord = {
      ...prev,
      ...patch,
      id: recId,
      phase,
    };
    setRecords((curr) => ({ ...curr, [studentId]: updated }));

    const existingPending = pendingDirtyRef.current.get(recId);
    pendingDirtyRef.current.set(recId, {
      student,
      phase,
      patch: { ...(existingPending?.patch ?? {}), ...patch },
    });
    setDirtyCount(pendingDirtyRef.current.size);
    setSaveState("dirty");
    setSaveError(null);
    saveRecords();
  };

  const entryMetrics = useMemo(() => {
    let mastered = 0;
    let needsCare = 0;
    let pending = 0;
    for (const s of studentsInClass) {
      const rec = records[s.id] ?? defaultRecord(s, phase);
      const vals = [rec.banglaReading, rec.mathFourRules, rec.englishReading];
      if (vals.every((v) => v === "yes")) mastered += 1;
      else if (vals.some((v) => v === "no")) needsCare += 1;
      else pending += 1;
    }
    const completed = studentsInClass.filter((s) => {
      const rec = records[s.id] ?? defaultRecord(s, phase);
      return (
        rec.banglaReading !== "unassessed" &&
        rec.mathFourRules !== "unassessed" &&
        rec.englishReading !== "unassessed"
      );
    }).length;
    return {
      total: studentsInClass.length,
      completed,
      mastered,
      needsCare,
      pending,
      pct:
        studentsInClass.length > 0
          ? Math.round((completed / studentsInClass.length) * 100)
          : 0,
    };
  }, [studentsInClass, records, phase]);

  const filteredEntryStudents = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    return studentsInClass.filter((s) => {
      const rec = records[s.id] ?? defaultRecord(s, phase);
      const vals = [rec.banglaReading, rec.mathFourRules, rec.englishReading];
      if (entryFilter === "mastered" && !vals.every((v) => v === "yes")) {
        return false;
      }
      if (entryFilter === "needs_care" && !vals.some((v) => v === "no")) {
        return false;
      }
      if (entryFilter === "pending" && !vals.some((v) => v === "unassessed")) {
        return false;
      }
      if (q) {
        const rollMatch =
          String(s.roll).includes(q) || toBn(s.roll).includes(q);
        const nameMatch = s.name.toLowerCase().includes(q);
        if (!rollMatch && !nameMatch) return false;
      }
      return true;
    });
  }, [studentsInClass, records, phase, entryFilter, entrySearch]);

  // Summary across all classes, derived from live data for active phase.
  const mtrMap = useMemo(() => {
    const map: Record<string, MTRRecord> = {};
    for (const r of mtrAll ?? []) {
      if (r.phase === phase || (!r.phase && phase === "baseline")) {
        map[r.studentId] = r;
      }
    }
    return map;
  }, [mtrAll, phase]);

  function skillCounts(cid: number, skill: SkillKey) {
    const list = (studentsAll ?? []).filter((s) => s.classId === cid);
    let yes = 0;
    let no = 0;
    let unassessed = 0;
    for (const s of list) {
      const st = (mtrMap[s.id] ?? defaultRecord(s, phase))[skill];
      if (st === "yes") yes++;
      else if (st === "no") no++;
      else unassessed++;
    }
    const assessed = yes + no;
    return {
      total: list.length,
      yes,
      no,
      unassessed,
      achievedPct: assessed ? (yes / assessed) * 100 : null,
    };
  }

  function classSummary(cid: number) {
    const r = { yes: 0, no: 0, unassessed: 0 };
    for (const sk of SKILLS) {
      const c = skillCounts(cid, sk.key);
      r.yes += c.yes;
      r.no += c.no;
      r.unassessed += c.unassessed;
    }
    const total = (studentsAll ?? []).filter((s) => s.classId === cid).length;
    const assessed = r.yes + r.no;
    return {
      total,
      ...r,
      achievedPct: assessed ? (r.yes / assessed) * 100 : null,
    };
  }

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (savedTimerRef.current !== undefined) {
        clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const cleanup = setupBeforeUnloadWarning(dirtyCount > 0);
    return cleanup;
  }, [dirtyCount]);

  // Print the official form only.
  useEffect(() => {
    if (!printing) return;
    const onAfter = () => setPrinting(false);
    window.addEventListener("afterprint", onAfter);
    window.print();
    return () => window.removeEventListener("afterprint", onAfter);
  }, [printing]);

  if (!school)
    return <p className="text-gray-500 dark:text-slate-400 p-4">লোড হচ্ছে…</p>;

  if (printing) {
    return (
      <div>
        <div className="no-print mb-4 flex justify-end">
          <button
            type="button"
            onClick={() => setPrinting(false)}
            className="px-4 py-2 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-gray-800 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700"
          >
            ← প্রিন্ট ভিউ থেকে ফিরুন
          </button>
        </div>
        <OfficialForm school={school} skillCounts={skillCounts} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-bd-green-900 dark:text-emerald-300">
            অগ্রগতি ট্র্যাকিং (MTR ও FLN)
          </h1>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
            জাতীয় প্রাথমিক শিক্ষাক্রম ও FLN নির্দেশিকা অনুযায়ী তিন প্রান্তিকের শিখন
            অগ্রগতি
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/app/skill-gap"
            className="rounded-xl border px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 bg-bd-green-50 dark:bg-emerald-950/50 text-bd-green-800 dark:text-emerald-300 border-bd-green-300 dark:border-emerald-800 hover:bg-bd-green-100 dark:hover:bg-emerald-900/50 font-semibold transition-colors"
          >
            <SkillGapIcon size={15} />
            <span>স্কিল-গ্যাপ হিটম্যাপ</span>
          </Link>
          <Link
            to="/app/data-entry"
            className="rounded-xl border px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-semibold transition-colors"
          >
            <DataEntryIcon size={15} />
            <span>এন্ট্রি ককপিট</span>
          </Link>
        </div>
      </div>

      {/* Tabs & Phase Selector */}
      <div className="no-print mt-3 flex flex-wrap items-stretch justify-between gap-2.5">
        <div className="flex flex-wrap items-stretch gap-1.5 w-full xl:w-auto">
          {[
            { k: "entry", label: "মূল্যায়ন এন্ট্রি" },
            { k: "summary", label: "সারসংক্ষেপ" },
            { k: "official", label: "সরকারি ফর্ম" },
          ].map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => {
                saveRecords.flush();
                setTab(t.k as "entry" | "summary" | "official");
              }}
              className={`flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center px-3.5 sm:px-5 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-all duration-200 whitespace-nowrap ${
                tab === t.k ? "tab-active" : "tab-inactive"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* FLN Phase Pills */}
        <div className="flex flex-wrap items-stretch rounded-lg bg-gray-100 dark:bg-slate-800 p-1 border border-gray-200 dark:border-slate-700 text-xs font-semibold gap-1 w-full xl:w-auto">
          {FLN_PHASES.map((item) => (
            <button
              key={item.p}
              type="button"
              onClick={() => {
                saveRecords.flush();
                setPhase(item.p);
              }}
              className={`flex-1 xl:flex-initial min-w-fit px-2.5 sm:px-3 py-1.5 rounded-md transition-all text-center whitespace-nowrap ${
                phase === item.p
                  ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-bd-green-300 shadow-sm font-bold"
                  : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "entry" && (
        <div className="mt-5 space-y-4">
          <div className="no-print flex flex-wrap items-stretch gap-1.5">
            {(allClasses.length ? allClasses : []).map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => {
                  saveRecords.flush();
                  setClassId(cls.id);
                }}
                className={`flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-all duration-200 whitespace-nowrap ${
                  classId === cls.id ? "tab-active" : "tab-inactive"
                }`}
              >
                {cls.name}
              </button>
            ))}
          </div>

          {/* Live Class MTR Progress & Quick Filter Strip */}
          {studentsInClass.length > 0 && (
            <div className="no-print rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900/90 p-3.5 sm:p-4 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                  <span className="font-heading font-bold text-slate-900 dark:text-slate-100">
                    মূল্যায়ন অগ্রগতি:
                  </span>
                  <span className="font-heading font-extrabold text-bd-green-800 dark:text-emerald-300 tabular-nums">
                    {toBn(entryMetrics.completed)}/{toBn(entryMetrics.total)} জন
                    ({toBn(entryMetrics.pct)}%)
                  </span>
                </div>
                <input
                  type="search"
                  value={entrySearch}
                  onChange={(e) => setEntrySearch(e.target.value)}
                  placeholder="রোল বা নাম খুঁজুন…"
                  aria-label="রোল বা নাম খুঁজুন"
                  className="w-full sm:w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-bd-green-600"
                />
              </div>

              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-bd-green-700 via-emerald-500 to-amber-400 transition-all duration-300"
                  style={{ width: `${entryMetrics.pct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      k: "all",
                      label: `সবাই (${toBn(entryMetrics.total)})`,
                    },
                    {
                      k: "pending",
                      label: `বাকি (${toBn(entryMetrics.pending)})`,
                    },
                    {
                      k: "mastered",
                      label: `সব সক্ষম (${toBn(entryMetrics.mastered)})`,
                    },
                    {
                      k: "needs_care",
                      label: `সহায়তা প্রয়োজন (${toBn(entryMetrics.needsCare)})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setEntryFilter(f.k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all tabular-nums ${
                      entryFilter === f.k
                        ? "bg-bd-green-800 text-white shadow-xs"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700/80"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Premium 100% Responsive Student MTR Grid (1 col mobile, 2 col md/lg, 3 col 2xl) */}
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5 sm:gap-4">
            {filteredEntryStudents.map((s) => {
              const rec = records[s.id] ?? defaultRecord(s, phase);
              const vals = [
                rec.banglaReading,
                rec.mathFourRules,
                rec.englishReading,
              ];
              const yesCount = vals.filter((v) => v === "yes").length;
              const hasNo = vals.some((v) => v === "no");
              const allYes = yesCount === SKILLS.length;
              const rollPadded = s.roll < 10 ? `0${s.roll}` : `${s.roll}`;

              const accentBarClass = allYes
                ? "from-bd-green-700 via-emerald-500 to-amber-400"
                : hasNo
                  ? "from-rose-600 via-amber-500 to-rose-500"
                  : "from-slate-300 via-emerald-600/40 to-slate-300 dark:from-slate-700 dark:via-emerald-700/50 dark:to-slate-700";

              return (
                <article
                  key={s.id}
                  className={`rounded-2xl border bg-white dark:bg-slate-900/95 shadow-xs hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col ${
                    allYes
                      ? "border-emerald-300/80 dark:border-emerald-800/70"
                      : hasNo
                        ? "border-rose-300/80 dark:border-rose-800/70"
                        : "border-slate-200/90 dark:border-slate-700/80"
                  }`}
                >
                  {/* Dynamic Mastery Top Hairline */}
                  <div
                    aria-hidden="true"
                    className={`h-1 w-full bg-gradient-to-r ${accentBarClass}`}
                  />

                  {/* Student Header */}
                  <div className="px-4 pt-3.5 pb-3 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="shrink-0 inline-flex items-center justify-center min-w-10 h-9 px-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/90 dark:border-emerald-800/70 text-bd-green-900 dark:text-emerald-200 font-heading font-extrabold text-xs sm:text-sm tabular-nums">
                        {toBn(rollPadded)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-heading font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-snug truncate">
                          {s.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          রোল {toBn(s.roll)}
                          {s.section ? ` • শাখা ${s.section}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!allYes && (
                        <button
                          type="button"
                          onClick={() => setAllSkills(s.id, "yes")}
                          title="সব দক্ষতা হ্যাঁ চিহ্নিত করুন"
                          className="no-print px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border border-emerald-200 dark:border-emerald-800/70 text-bd-green-800 dark:text-emerald-200 text-xs font-heading font-semibold transition-colors whitespace-nowrap"
                        >
                          সব হ্যাঁ
                        </button>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-heading font-bold tabular-nums border whitespace-nowrap ${
                          allYes
                            ? "bg-emerald-50 dark:bg-emerald-950/60 text-bd-green-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                            : hasNo
                              ? "bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {allYes && <CheckIcon size={12} className="shrink-0" />}
                        <span>
                          {allYes
                            ? "৩/৩"
                            : hasNo
                              ? "সহায়তা"
                              : `${toBn(yesCount)}/৩`}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Skill Assessment Rows */}
                  <div className="px-3.5 pb-3.5 flex-1">
                    <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/45 border border-slate-200/70 dark:border-slate-700/60 divide-y divide-slate-200/70 dark:divide-slate-700/60">
                      {SKILLS.map((sk) => {
                        const status = rec[sk.key];
                        const dotClass =
                          status === "yes"
                            ? "bg-emerald-500"
                            : status === "no"
                              ? "bg-rose-500"
                              : "bg-slate-300 dark:bg-slate-600";
                        return (
                          <div
                            key={sk.key}
                            className="p-2.5 sm:px-3 flex flex-col sm:flex-row sm:items-center sm:justify-between md:flex-col md:items-stretch xl:flex-row xl:items-center xl:justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                aria-hidden="true"
                                className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
                              />
                              <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-snug">
                                {sk.label}
                              </span>
                            </div>
                            <TriState
                              value={status}
                              skillLabel={`${s.name} — ${sk.label}`}
                              onChange={(v) =>
                                setSkill(rec.studentId, sk.key, v)
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {studentsInClass.length === 0 && (
            <p className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              এই ক্লাসে কোনো শিক্ষার্থী নেই।
            </p>
          )}
          {studentsInClass.length > 0 && filteredEntryStudents.length === 0 && (
            <p className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              নির্বাচিত ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
            </p>
          )}
          {saveState === "saving" && (
            <div
              role="status"
              className="no-print fixed bottom-20 xl:bottom-6 right-4 z-30 rounded-full bg-blue-700 px-5 py-2.5 text-white text-sm font-medium shadow-soft-lg inline-flex items-center gap-1.5"
            >
              <span>সংরক্ষণ হচ্ছে…</span>
            </div>
          )}
          {saveState === "error" && (
            <div
              role="alert"
              className="no-print fixed bottom-20 xl:bottom-6 right-4 z-30 rounded-full bg-rose-700 px-5 py-2.5 text-white text-sm font-medium shadow-soft-lg inline-flex items-center gap-1.5"
            >
              <span>ত্রুটি{saveError ? `: ${saveError}` : ""}</span>
            </div>
          )}
          {saveState === "dirty" && (
            <div
              role="status"
              className="no-print fixed bottom-20 xl:bottom-6 right-4 z-30 rounded-full bg-amber-600 px-5 py-2.5 text-white text-sm font-medium shadow-soft-lg inline-flex items-center gap-1.5"
            >
              <span>অপেক্ষমান…</span>
            </div>
          )}
          {saveState === "saved" && (
            <div
              role="status"
              className="no-print fixed bottom-20 xl:bottom-6 right-4 z-30 rounded-full bg-bd-green-700 px-5 py-2.5 text-white text-sm font-medium shadow-soft-lg inline-flex items-center gap-1.5"
            >
              <CheckIcon size={14} />
              <span>সংরক্ষিত</span>
            </div>
          )}
        </div>
      )}

      {tab === "summary" && (
        <div className="mt-5 glass-card p-6">
          <h2 className="text-lg font-heading font-semibold mb-4 text-bd-green-900 dark:text-bd-green-300">
            ক্লাসভিত্তিক MTR সারসংক্ষেপ
          </h2>
          <div className="sm:hidden mb-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-bd-green-200/60 dark:border-emerald-800/50 px-3 py-1 text-micro font-semibold text-bd-green-900 dark:text-emerald-200 text-center">
            ডানে-বামে স্ক্রল করে সব কলাম দেখুন ↔
          </div>
          <div
            className="overflow-x-auto rounded-xl border border-bd-green-100 dark:border-slate-700"
            tabIndex={0}
            role="region"
            aria-label="ক্লাসভিত্তিক MTR সারসংক্ষেপ টেবিল"
          >
            <table className="w-full text-left border-collapse min-w-[560px]">
              <thead>
                <tr className="text-sm text-bd-green-800 dark:text-bd-green-300 bg-bd-green-50/50 dark:bg-bd-green-900/20">
                  <th className="sticky left-0 z-10 bg-emerald-50 dark:bg-slate-800 py-3 pl-4 pr-4 font-semibold border-r border-bd-green-100 dark:border-slate-700">
                    ক্লাস
                  </th>
                  <th className="py-3 pr-4 font-semibold">মোট</th>
                  <th className="py-3 pr-4 font-semibold">সক্ষম</th>
                  <th className="py-3 pr-4 font-semibold">অক্ষম</th>
                  <th className="py-3 pr-4 font-semibold">মূল্যায়ন বাকি</th>
                  <th className="py-3 font-semibold">% অর্জন</th>
                </tr>
              </thead>
              <tbody>
                {(allClasses.length ? allClasses : []).map((cls) => {
                  const sm = classSummary(cls.id);
                  return (
                    <tr key={cls.id} className="border-t border-bd-green-100">
                      <td className="sticky left-0 bg-white dark:bg-slate-900 py-3 pl-4 pr-4 font-medium border-r border-bd-green-100 dark:border-slate-700">
                        {cls.name}
                      </td>
                      <td className="py-3 pr-4">{sm.total}</td>
                      <td className="py-3 pr-4">{sm.yes}</td>
                      <td className="py-3 pr-4">{sm.no}</td>
                      <td className="py-3 pr-4">{sm.unassessed}</td>
                      <td className="py-3">
                        {sm.achievedPct != null
                          ? sm.achievedPct.toFixed(1) + "%"
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs text-gray-400 dark:text-slate-400 font-medium">
            % অর্জন = সক্ষম ÷ (সক্ষম + অক্ষম) — মূল্যায়ন-বাকি শিক্ষার্থী গণনায় আসে না।
          </p>
        </div>
      )}

      {tab === "official" && (
        <div className="mt-5">
          <div className="no-print mb-4">
            <button
              type="button"
              disabled={printing}
              className="btn-primary inline-flex items-center gap-1.5 disabled:opacity-50"
              onClick={() => {
                if (!printing) setPrinting(true);
              }}
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট করুন (সরকারি ফর্ম)</span>
            </button>
          </div>
          <OfficialForm school={school} skillCounts={skillCounts} />
        </div>
      )}
    </div>
  );
}

function OfficialForm({
  school,
  skillCounts,
}: {
  school: School;
  skillCounts: (
    cid: number,
    skill: SkillKey,
  ) => {
    total: number;
    yes: number;
    no: number;
    unassessed: number;
    achievedPct: number | null;
  };
}) {
  const logoSrc = school.logoUrl || "/dpe-logo.svg";
  const address = [
    school.village,
    school.postOffice,
    school.upazila,
    school.district,
  ]
    .filter(Boolean)
    .join(", ");
  const academicYear = school.academicYear || String(new Date().getFullYear());
  const printedDateBn = new Date().toLocaleDateString("bn-BD", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const rowsData = OFFICIAL_ROWS.map((row) => ({
    ...row,
    counts: skillCounts(row.classId, row.skill),
  }));

  const totals = rowsData.reduce(
    (acc, r) => ({
      total: acc.total + r.counts.total,
      yes: acc.yes + r.counts.yes,
      no: acc.no + r.counts.no,
      unassessed: acc.unassessed + r.counts.unassessed,
    }),
    { total: 0, yes: 0, no: 0, unassessed: 0 },
  );
  const totalAssessed = totals.yes + totals.no;
  const totalPct =
    totalAssessed > 0 ? (totals.yes / totalAssessed) * 100 : null;

  return (
    <div className="doc-cert-sheet official-print w-full overflow-hidden print:overflow-visible mx-auto max-w-4xl print:max-w-none bg-white text-slate-900 border-2 border-bd-green-800 rounded-2xl print:rounded-none p-3.5 sm:p-6 print:p-4 shadow-md print:shadow-none">
      {/* Top Emerald-Gold Accent Bar */}
      <div
        aria-hidden="true"
        className="-mx-3.5 -mt-3.5 sm:-mx-6 sm:-mt-6 print:-mx-4 print:-mt-4 mb-4 h-1.5 bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800"
      />

      {/* Print-Friendly Archival Official Header */}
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
            <h2 className="text-base sm:text-xl font-heading font-extrabold text-bd-green-950 leading-snug break-words">
              {school.name}
            </h2>
            {address && (
              <p className="text-xs text-slate-600 font-medium break-words">
                {address}
              </p>
            )}
          </div>
        </div>
        <div className="w-full sm:w-auto text-left sm:text-right print:text-right shrink-0 text-xs text-slate-700 leading-snug space-y-0.5">
          <div className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-50 border border-bd-green-800 font-heading font-bold text-bd-green-950">
            MID TERM REVIEW (MTR) — সরকারি ফর্ম
          </div>
          <p>
            শিক্ষাবর্ষ: <strong>{toBn(academicYear)}</strong>
          </p>
          <p>তারিখ: {printedDateBn}</p>
        </div>
      </div>

      {/* Responsive & Print-Safe Low-Ink Table */}
      <div
        tabIndex={0}
        role="region"
        aria-label="সরকারি এমটিআর ফর্ম টেবিল"
        className="w-full overflow-x-auto rounded-lg border border-slate-300 print:overflow-visible print:border-0"
      >
        <table className="w-full border-collapse text-xs sm:text-sm print:text-xs">
          <thead>
            <tr className="bg-emerald-50 text-bd-green-950 border-b-2 border-bd-green-800">
              <th className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center font-heading font-extrabold whitespace-nowrap">
                ক্রমিক
              </th>
              <th className="border border-slate-300 px-2.5 py-2 print:px-2 print:py-1.5 text-left font-heading font-extrabold">
                শ্রেণি ও বিষয়
              </th>
              <th className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center font-heading font-extrabold whitespace-nowrap">
                মোট
              </th>
              <th className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center font-heading font-extrabold whitespace-nowrap">
                সক্ষম
              </th>
              <th className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center font-heading font-extrabold whitespace-nowrap">
                অক্ষম
              </th>
              <th className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center font-heading font-extrabold whitespace-nowrap">
                মূল্যায়ন বাকি
              </th>
              <th className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center font-heading font-extrabold whitespace-nowrap">
                % অর্জন
              </th>
            </tr>
          </thead>
          <tbody>
            {rowsData.map((row, i) => {
              const c = row.counts;
              return (
                <tr
                  key={row.label}
                  className={i % 2 === 1 ? "bg-slate-50" : "bg-white"}
                >
                  <td className="border border-slate-300 px-2 py-1.5 print:px-1.5 print:py-1 text-center font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                    {toBn(i + 1)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 print:px-2 print:py-1 font-semibold text-slate-900">
                    {row.label}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 print:px-1.5 print:py-1 text-center font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                    {toBn(c.total)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 print:px-1.5 print:py-1 text-center font-bold text-bd-green-950 tabular-nums whitespace-nowrap">
                    {toBn(c.yes)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 print:px-1.5 print:py-1 text-center font-bold text-bd-red-700 tabular-nums whitespace-nowrap">
                    {toBn(c.no)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 print:px-1.5 print:py-1 text-center text-slate-700 tabular-nums whitespace-nowrap">
                    {toBn(c.unassessed)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 print:px-1.5 print:py-1 text-center font-bold text-amber-950 tabular-nums whitespace-nowrap">
                    {c.achievedPct != null
                      ? `${toBn(c.achievedPct.toFixed(1))}%`
                      : "—"}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-emerald-50 font-heading font-extrabold text-bd-green-950 border-t-2 border-bd-green-800">
              <td
                colSpan={2}
                className="border border-slate-300 px-2.5 py-2 print:px-2 print:py-1.5 text-right"
              >
                সর্বমোট
              </td>
              <td className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center tabular-nums whitespace-nowrap">
                {toBn(totals.total)}
              </td>
              <td className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center tabular-nums whitespace-nowrap">
                {toBn(totals.yes)}
              </td>
              <td className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center text-bd-red-700 tabular-nums whitespace-nowrap">
                {toBn(totals.no)}
              </td>
              <td className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center tabular-nums whitespace-nowrap">
                {toBn(totals.unassessed)}
              </td>
              <td className="border border-slate-300 px-2 py-2 print:px-1.5 print:py-1.5 text-center text-amber-950 tabular-nums whitespace-nowrap">
                {totalPct != null ? `${toBn(totalPct.toFixed(1))}%` : "—"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Triple Official Signature Block (div, never footer) */}
      <div className="mt-8 print:mt-6 grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-5 sm:gap-6 text-center text-xs text-slate-700">
        <div className="flex flex-col items-center justify-end">
          <div className="h-9" />
          <div className="w-full border-t border-slate-500 pt-1.5 font-heading font-bold text-slate-800">
            শ্রেণি শিক্ষক
          </div>
        </div>
        <div className="flex flex-col items-center justify-end">
          {school.headTeacherSignatureUrl ? (
            <img
              src={school.headTeacherSignatureUrl}
              alt="প্রধান শিক্ষকের স্বাক্ষর"
              className="h-9 object-contain mb-0.5"
            />
          ) : (
            <div className="h-9" />
          )}
          <div className="w-full border-t border-slate-500 pt-1.5 font-heading font-bold text-slate-800">
            প্রধান শিক্ষক
          </div>
        </div>
        <div className="flex flex-col items-center justify-end">
          <div className="h-9" />
          <div className="w-full border-t border-slate-500 pt-1.5 font-heading font-bold text-slate-800">
            সহকারী উপজেলা শিক্ষা অফিসার (ATEO)
          </div>
        </div>
      </div>
    </div>
  );
}
