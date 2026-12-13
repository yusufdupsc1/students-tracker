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
}: {
  value: MTRSkillStatus;
  onChange: (v: MTRSkillStatus) => void;
}) {
  const opts: { v: MTRSkillStatus; label: string; active: string }[] = [
    {
      v: "unassessed",
      label: "—",
      active:
        "bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-400 font-bold border border-gray-200 dark:border-slate-600",
    },
    {
      v: "yes",
      label: "হ্যাঁ",
      active: "bg-bd-green-600 text-white font-bold shadow-sm",
    },
    {
      v: "no",
      label: "না",
      active: "bg-bd-red-600 text-white font-bold shadow-sm",
    },
  ];
  return (
    <div className="inline-flex rounded-xl border border-bd-green-200 dark:border-slate-700 overflow-hidden bg-white/60 dark:bg-slate-800/40">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          title={
            o.v === "unassessed"
              ? "মূল্যায়ন হয়নি"
              : o.v === "yes"
                ? "সক্ষম"
                : "অক্ষম"
          }
          onClick={() => onChange(o.v)}
          className={`px-3 py-1.5 text-xs sm:text-sm min-w-[40px] sm:min-w-[48px] transition-all duration-200 ${
            value === o.v
              ? o.active
              : "bg-transparent text-gray-500 dark:text-slate-400 hover:bg-bd-green-50 dark:hover:bg-slate-800/50"
          }`}
        >
          {o.label}
        </button>
      ))}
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

  // Per-class data for the entry view.
  const studentsInClass = useMemo(
    () => (studentsAll ?? []).filter((s) => s.classId === classId),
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
            Progress ট্র্যাকিং (MTR & FLN)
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

          {studentsInClass.map((s) => {
            const rec = records[s.id] ?? defaultRecord(s, phase);
            return (
              <div
                key={s.id}
                className="glass-card p-4 hover:shadow-soft-lg transition-all duration-200"
              >
                <div className="font-heading font-semibold text-base">
                  রোল {s.roll} — {s.name}
                </div>
                {SKILLS.map((sk) => (
                  <div
                    key={sk.key}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between mt-3 gap-2 sm:gap-3"
                  >
                    <span className="text-sm text-gray-600 dark:text-slate-400 font-medium">
                      {sk.label}
                    </span>
                    <TriState
                      value={rec[sk.key]}
                      onChange={(v) => setSkill(rec.studentId, sk.key, v)}
                    />
                  </div>
                ))}
              </div>
            );
          })}
          {studentsInClass.length === 0 && (
            <p className="text-gray-500 dark:text-slate-400">
              এই ক্লাসে কোনো শিক্ষার্থী নেই।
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
          <div
            className="overflow-x-auto rounded-xl border border-bd-green-100 dark:border-slate-700"
            tabIndex={0}
            role="region"
            aria-label="ক্লাসভিত্তিক MTR সারসংক্ষেপ টেবিল"
          >
            <table className="w-full text-left border-collapse min-w-[560px]">
              <thead>
                <tr className="text-sm text-bd-green-800 dark:text-bd-green-300 bg-bd-green-50/50 dark:bg-bd-green-900/20">
                  <th className="py-3 pr-4 font-semibold">ক্লাস</th>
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
                      <td className="py-3 pr-4 font-medium">{cls.name}</td>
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
  return (
    <div className="official-print mx-auto max-w-[800px] border-2 border-bd-green-800 dark:border-slate-700 rounded-2xl p-6 bg-white dark:bg-slate-900 shadow-soft-lg">
      <div className="text-center">
        <div className="text-2xl font-heading font-bold text-bd-green-900 dark:text-bd-green-300">
          {school.name}
        </div>
        <div className="text-sm text-gray-600 dark:text-slate-400 font-medium">
          {school.village}, {school.postOffice}, {school.upazila},{" "}
          {school.district}
        </div>
        <div className="mt-2 h-0.5 bg-gradient-to-r from-transparent via-gold to-transparent" />
        <div className="mt-2 text-sm font-heading font-semibold text-gold">
          <span lang="en" className="tracking-[0.2em]">
            MID TERM REVIEW (MTR)
          </span>{" "}
          — সরকারি ফর্ম
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="সরকারি এমটিআর ফর্ম টেবিল"
        className="overflow-x-auto"
      >
        <table className="mt-4 w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-bd-green-800 to-bd-green-700 text-white">
              <th className="border border-bd-green-700 px-3 py-2 text-center font-semibold">
                ক্রমিক
              </th>
              <th className="border border-bd-green-700 px-3 py-2 text-left font-semibold">
                শ্রেণি ও বিষয়
              </th>
              <th className="border border-bd-green-700 px-3 py-2 text-center font-semibold">
                মোট
              </th>
              <th className="border border-bd-green-700 px-3 py-2 text-center font-semibold">
                সক্ষম
              </th>
              <th className="border border-bd-green-700 px-3 py-2 text-center font-semibold">
                অক্ষম
              </th>
              <th className="border border-bd-green-700 px-3 py-2 text-center font-semibold">
                মূল্যায়ন বাকি
              </th>
              <th className="border border-bd-green-700 px-3 py-2 text-center font-semibold">
                % অর্জন
              </th>
            </tr>
          </thead>
          <tbody>
            {OFFICIAL_ROWS.map((row, i) => {
              const c = skillCounts(row.classId, row.skill);
              return (
                <tr
                  key={row.label}
                  className="hover:bg-bd-green-50/30 dark:hover:bg-slate-800/50 transition-colors duration-150"
                >
                  <td className="border border-bd-green-200 dark:border-slate-700 px-3 py-2 text-center">
                    {i + 1}
                  </td>
                  <td className="border border-bd-green-200 dark:border-slate-700 px-3 py-2 font-medium">
                    {row.label}
                  </td>
                  <td className="border border-bd-green-200 dark:border-slate-700 px-3 py-2 text-center">
                    {c.total}
                  </td>
                  <td className="border border-bd-green-200 dark:border-slate-700 px-3 py-2 text-center">
                    {c.yes}
                  </td>
                  <td className="border border-bd-green-200 dark:border-slate-700 px-3 py-2 text-center">
                    {c.no}
                  </td>
                  <td className="border border-bd-green-200 dark:border-slate-700 px-3 py-2 text-center">
                    {c.unassessed}
                  </td>
                  <td className="border border-bd-green-200 dark:border-slate-700 px-3 py-2 text-center">
                    {c.achievedPct != null
                      ? c.achievedPct.toFixed(1) + "%"
                      : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex justify-between text-sm">
        <div className="border-t border-gray-400 dark:border-slate-600 pt-2 w-1/3 text-center text-gray-600 dark:text-slate-400">
          শিক্ষক
        </div>
        <div className="border-t border-gray-400 dark:border-slate-600 pt-2 w-1/3 text-center text-gray-600 dark:text-slate-400">
          প্রধান শিক্ষক
        </div>
      </div>
    </div>
  );
}
