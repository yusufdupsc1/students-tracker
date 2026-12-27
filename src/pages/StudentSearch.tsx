import { StudentDocShortcuts } from "../components/molecules/StudentDocShortcuts";
import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import {
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  calculateMeritRank,
} from "../lib/calculations";
import { computeStudentAttendanceRate } from "../lib/attendance";
import {
  isRecentSearches,
  readValidatedStorage,
} from "../lib/lightweightParsers";
import { resolveStudentPhone } from "../lib/guardianOutreach";
import { toBn } from "../lib/numerals";
import { buildDeviceSmsLink, buildWhatsAppLink } from "../lib/smsGateway";
import { useAuth } from "../contexts/AuthContext";
import type {
  AttendanceRecord,
  Student,
  ClassConfig,
  MTRRecord,
  MTRSkillStatus,
} from "../types";
import { CLASS_NAMES } from "../lib/classes";
import {
  CloseIcon,
  CheckIcon,
  SearchIcon,
  SmsIcon,
  StudentAvatar,
  WhatsAppIcon,
} from "../components/atoms";

type SkillKey = "banglaReading" | "mathFourRules" | "englishReading";
const SKILLS: { key: SkillKey; label: string }[] = [
  { key: "banglaReading", label: "বাংলা সাবলীল পঠন" },
  { key: "mathFourRules", label: "গণিত চার নিয়ম দক্ষতা" },
  { key: "englishReading", label: "English সাবলীল পঠন" },
];

const RESULT_STYLE: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60",
  Fail: "bg-red-50 dark:bg-rose-950/50 text-red-700 dark:text-rose-300 border-red-200 dark:border-rose-800/60",
  Incomplete:
    "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60",
};
const RESULT_LABEL: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "উত্তীর্ণ",
  Fail: "অনুত্তীর্ণ",
  Incomplete: "অসম্পূর্ণ",
};

function defaultRecord(s: Student): MTRRecord {
  return {
    id: `${s.classId}_${s.roll}`,
    studentId: s.id,
    classId: s.classId,
    roll: s.roll,
    banglaReading: "unassessed",
    mathFourRules: "unassessed",
    englishReading: "unassessed",
  };
}

function skillPill(v: MTRSkillStatus) {
  const map = {
    yes: { t: "হ্যাঁ", c: "bg-emerald-600 text-white" },
    no: { t: "না", c: "bg-red-600 text-white" },
    unassessed: {
      t: "—",
      c: "bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400 border border-gray-200 dark:border-slate-700",
    },
  };
  const { t, c } = map[v];
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${c}`}
    >
      {t}
    </span>
  );
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

function normalize(s: string) {
  // NFC first: stored data is largely NFD (from the xlsx source) while typed
  // queries are usually NFC — without canonicalization, `.includes()` misses
  // matches on characters like য় (U+09DF vs U+09AF+U+09BC).
  // Also fold Bengali digits (০-৯) to ASCII (0-9) so Bengali roll/phone searches match.
  return s
    .normalize("NFC")
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

type StatusFilter = "all" | "Pass" | "Fail" | "Incomplete" | "noPhone";

const RECENT_KEY = "bejkhonda-recent-searches";

export default function StudentSearch() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id;
  const [query, setQuery] = useState("");
  const [filterClass, setFilterClass] = useState<number | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [recent, setRecent] = useState<string[]>(() => {
    return (
      readValidatedStorage({
        storage: typeof localStorage !== "undefined" ? localStorage : undefined,
        key: RECENT_KEY,
        validate: isRecentSearches,
        parseAsJson: true,
        source: "StudentSearch.recentSearches",
        removeOnInvalid: true,
      }) ?? []
    );
  });

  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students.where("schoolId").equals(schoolId).toArray()
        : db.students.toArray(),
    [schoolId],
  );
  const classes = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).toArray()
        : db.classes.toArray(),
    [schoolId],
  );
  const scale = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const mtrAll = useLiveQuery(
    () =>
      schoolId
        ? db.mtrRecords.where("schoolId").equals(schoolId).toArray()
        : db.mtrRecords.toArray(),
    [schoolId],
  );
  const attendanceAll = useLiveQuery(
    () =>
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : db.attendance.toArray(),
    [schoolId],
  );

  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of attendanceAll ?? []) {
      const arr = map.get(r.studentId);
      if (arr) arr.push(r);
      else map.set(r.studentId, [r]);
    }
    return map;
  }, [attendanceAll]);

  const classMap = useMemo(() => {
    const m = new Map<number, ClassConfig>();
    for (const c of classes ?? []) m.set(c.id, c);
    return m;
  }, [classes]);

  const mtrMap = useMemo(() => {
    const phaseRank: Record<string, number> = {
      baseline: 1,
      midline: 2,
      endline: 3,
    };
    const assessedCount = (r: MTRRecord) =>
      (r.banglaReading !== "unassessed" ? 1 : 0) +
      (r.mathFourRules !== "unassessed" ? 1 : 0) +
      (r.englishReading !== "unassessed" ? 1 : 0);

    const m = new Map<string, MTRRecord>();
    for (const r of mtrAll ?? []) {
      const prev = m.get(r.studentId);
      if (!prev) {
        m.set(r.studentId, r);
        continue;
      }
      const rPhase = phaseRank[r.phase ?? "baseline"] ?? 0;
      const pPhase = phaseRank[prev.phase ?? "baseline"] ?? 0;
      if (
        assessedCount(r) > assessedCount(prev) ||
        (assessedCount(r) === assessedCount(prev) && rPhase > pPhase)
      ) {
        m.set(r.studentId, r);
      }
    }
    return m;
  }, [mtrAll]);

  const ranksByClass = useMemo(() => {
    const out: Record<number, Record<string, number>> = {};
    for (const c of classes ?? []) {
      const list = (students ?? []).filter((s) => s.classId === c.id);
      out[c.id] = calculateMeritRank(list, c);
    }
    return out;
  }, [classes, students]);

  const q = normalize(query);
  const matches = useMemo(() => {
    let all = students ?? [];
    if (filterClass !== "all") {
      all = all.filter((s) => s.classId === filterClass);
    }
    if (statusFilter !== "all") {
      all = all.filter((s) => {
        if (statusFilter === "noPhone") {
          return !resolveStudentPhone(s).valid;
        }
        const cc = classMap.get(s.classId);
        if (!cc || !scale || scale.length === 0) return false;
        return calculateResult(s, cc, scale) === statusFilter;
      });
    }
    if (q === "") return all;
    return all.filter(
      (s) =>
        normalize(s.name).includes(q) ||
        String(s.roll).includes(q) ||
        normalize(s.guardian ?? "").includes(q) ||
        normalize(s.address ?? "").includes(q) ||
        normalize(s.village ?? "").includes(q) ||
        normalize(s.guardianPhone ?? "").includes(q) ||
        normalize(s.phone ?? "").includes(q),
    );
  }, [students, q, filterClass, statusFilter, classMap, scale]);

  const sortedMatches = useMemo(
    () =>
      [...matches].sort((a, b) => {
        if (a.classId !== b.classId) return a.classId - b.classId;
        return (a.roll || 0) - (b.roll || 0);
      }),
    [matches],
  );

  const pushRecent = (term: string) => {
    const t = term.trim();
    if (!t || t.length < 2) return;
    setRecent((prev) => {
      const next = [t, ...prev.filter((x) => x !== t)].slice(0, 5);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    if (q.length >= 2) {
      const t = setTimeout(() => pushRecent(q), 800);
      return () => clearTimeout(t);
    }
  }, [q]);

  if (!students || !classes || !scale || scale.length === 0) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 bg-gray-100 dark:bg-slate-800 rounded-xl w-48" />
        <div className="h-14 bg-gray-100 dark:bg-slate-800 rounded-2xl" />
        <div className="h-32 bg-gray-100 dark:bg-slate-800 rounded-2xl" />
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-3xl font-heading font-bold text-gray-900 dark:text-slate-100">
          অনুসন্ধান
        </h1>
        <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
          নাম, রোল, গ্রাম বা ফোন দিয়ে খুঁজুন — সব ডেটা লোকাল
        </p>
      </div>

      {/* Search — professional, trending with filter pills */}
      <div className="rounded-[1.5rem] bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 shadow-sm p-4 space-y-4">
        <div className="relative">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="নাম, রোল, অভিভাবক, গ্রাম, ফোন…"
            className="w-full rounded-2xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3.5 pl-12 pr-12 text-sm text-slate-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-800/90 focus:border-gray-900 dark:focus:border-slate-400 focus:outline-none focus:ring-4 focus:ring-gray-900/10 transition-[border-color,box-shadow]"
            aria-label="শিক্ষার্থী অনুসন্ধান"
          />
          <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-400 hover:text-gray-900 dark:hover:text-slate-200 transition-colors"
              aria-label="ক্লিয়ার করুন"
            >
              <CloseIcon size={16} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-xs font-medium text-gray-500 dark:text-slate-400 mr-0.5">
            ফিল্টার:
          </span>
          <button
            type="button"
            onClick={() => setFilterClass("all")}
            className={`flex-1 xl:flex-initial min-w-fit text-center px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${filterClass === "all" ? "bg-bd-green-800 text-white border-bd-green-800" : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:border-gray-300 dark:hover:border-slate-600"}`}
          >
            সব ক্লাস
          </button>
          {(classes ?? []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilterClass(c.id)}
              className={`flex-1 xl:flex-initial min-w-fit text-center px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${filterClass === c.id ? "bg-bd-green-800 text-white border-bd-green-800" : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:border-gray-300 dark:hover:border-slate-600"}`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-xs font-medium text-gray-500 dark:text-slate-400 mr-0.5">
            অবস্থা:
          </span>
          {(
            [
              ["all", "সব"],
              ["Pass", "উত্তীর্ণ"],
              ["Fail", "অনুত্তীর্ণ"],
              ["Incomplete", "অসম্পূর্ণ"],
              ["noPhone", "ফোন নেই"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === key
                  ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100"
                  : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:border-gray-300 dark:hover:border-slate-600"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {recent.length > 0 && !q && (
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-xs text-gray-400">সাম্প্রতিক:</span>
            {recent.map((r) => (
              <button
                key={r}
                onClick={() => setQuery(r)}
                className="px-2.5 py-1 rounded-full bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-xs text-gray-600 dark:text-slate-300 transition-colors"
              >
                {r}
              </button>
            ))}
            <button
              onClick={() => {
                setRecent([]);
                localStorage.removeItem(RECENT_KEY);
              }}
              className="text-xs text-gray-400 hover:text-gray-600 ml-1"
            >
              মুছুন
            </button>
          </div>
        )}
      </div>

      {/* Results meta */}
      <div className="flex items-center justify-between" aria-live="polite">
        <p className="text-sm text-gray-500 dark:text-slate-400">
          {q || filterClass !== "all" || statusFilter !== "all"
            ? `${toBn(sortedMatches.length)} জন পাওয়া গেছে`
            : `${toBn(students.length)} জন মোট`}
        </p>
        <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-medium">
          <CheckIcon size={12} />
          <span>ডেটা সংরক্ষিত</span>
        </span>
      </div>

      {students.length === 0 ? (
        <div className="rounded-[1.5rem] border-2 border-dashed border-gray-200 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900/50 p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 flex items-center justify-center mx-auto mb-3 text-gray-400 dark:text-slate-500">
            <SearchIcon size={22} />
          </div>
          <p className="font-medium text-gray-900 dark:text-slate-100">
            এখনও কোনো শিক্ষার্থী নেই
          </p>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            Roster থেকে যোগ করুন বা Import থেকে ফাইল আনুন
          </p>
        </div>
      ) : sortedMatches.length === 0 ? (
        <div className="rounded-[1.5rem] border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center shadow-sm">
          <p className="text-gray-900 dark:text-slate-100 font-medium">
            কোনো ফলাফল নেই
          </p>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            “{query}” এর সাথে মিলে যাওয়া শিক্ষার্থী পাওয়া যায়নি
          </p>
          <button
            onClick={() => {
              setQuery("");
              setFilterClass("all");
              setStatusFilter("all");
            }}
            className="mt-4 px-4 py-2 rounded-full bg-bd-green-800 text-white text-sm hover:bg-bd-green-900 transition-colors"
          >
            ফিল্টার রিসেট
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {sortedMatches.map((s) => {
            const cc = classMap.get(s.classId);
            if (!cc) return null;
            const avg = calculateAverage(s, cc);
            const { gpa } = lookupGpaAndGrade(avg, scale);
            const result = calculateResult(s, cc, scale);
            const total = calculateTotal(s, cc);
            const rank = ranksByClass[s.classId]?.[s.id];
            const rec = mtrMap.get(s.id) ?? defaultRecord(s);

            return (
              <div
                key={s.id}
                className="group rounded-[1.5rem] bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 p-5 hover:shadow-lg hover:shadow-gray-900/5 hover:border-gray-200 dark:hover:border-slate-700 hover:-translate-y-0.5 transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <StudentAvatar
                      name={s.name}
                      photoUrl={s.photoUrl}
                      size="md"
                      shape="rounded"
                    />
                    <div className="min-w-0">
                      <h3 className="font-heading font-semibold text-gray-900 dark:text-slate-100 truncate">
                        {s.name}
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 flex flex-wrap gap-2">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-6 h-6 rounded-lg bg-bd-green-800 text-white flex items-center justify-center text-xs font-bold tabular-nums">
                            {toBn(s.classId)}
                          </span>
                          {CLASS_NAMES[s.classId]}
                        </span>
                        <span className="tabular-nums">রোল {toBn(s.roll)}</span>
                        {s.guardian && <span>• {s.guardian}</span>}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold border ${RESULT_STYLE[result]}`}
                  >
                    {RESULT_LABEL[result]}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2 text-center">
                  <div className="rounded-2xl bg-gray-50 dark:bg-slate-800/80 p-3">
                    <div className="text-xs text-gray-500 dark:text-slate-400">
                      মোট
                    </div>
                    <div className="font-bold text-gray-900 dark:text-slate-100 tabular-nums">
                      {toBn(total)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-gray-50 dark:bg-slate-800/80 p-3">
                    <div className="text-xs text-gray-500 dark:text-slate-400">
                      গড়
                    </div>
                    <div className="font-bold text-gray-900 dark:text-slate-100 tabular-nums">
                      {toBn(avg.toFixed(1))}%
                    </div>
                  </div>
                  <div className="rounded-2xl bg-gray-50 dark:bg-slate-800/80 p-3">
                    <div className="text-xs text-gray-500 dark:text-slate-400">
                      GPA
                    </div>
                    <div className="font-bold text-gray-900 dark:text-slate-100 tabular-nums">
                      {toBn(gpa.toFixed(2))}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/40 p-3">
                    <div className="text-xs text-emerald-700 dark:text-emerald-300">
                      মেধা
                    </div>
                    <div className="font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {rank != null ? toBn(rank) : "—"}
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-gray-100 dark:border-slate-800">
                  <p className="text-xs font-semibold text-gray-500 dark:text-slate-400 mb-2">
                    MTR
                  </p>
                  <div className="flex gap-2">
                    {SKILLS.map((sk) => (
                      <div key={sk.key} className="flex-1 text-center">
                        <div className="text-xs text-gray-500 dark:text-slate-400 truncate">
                          {sk.label.split(" ")[0]}
                        </div>
                        <div className="mt-1 flex justify-center">
                          {skillPill(rec[sk.key])}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  {(() => {
                    const att = computeStudentAttendanceRate(
                      s,
                      attendanceByStudent.get(s.id),
                    );
                    const statusText =
                      att.latestStatus === "present"
                        ? "উপস্থিত"
                        : att.latestStatus === "absent"
                          ? "অনুপস্থিত"
                          : att.latestStatus === "leave"
                            ? "ছুটি"
                            : null;
                    return (
                      <div className="text-xs text-gray-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                        <span>
                          উপস্থিতি:{" "}
                          <b className="text-gray-900 dark:text-slate-100 tabular-nums">
                            {att.pct != null ? `${toBn(att.pct)}%` : "—"}
                          </b>
                        </span>
                        {att.totalDays > 0 && (
                          <span className="text-micro text-slate-500 dark:text-slate-400 tabular-nums">
                            ({toBn(att.presentDays)}/{toBn(att.totalDays)} দিন)
                          </span>
                        )}
                        {statusText && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-micro font-bold ${
                              att.latestStatus === "present"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : att.latestStatus === "absent"
                                  ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            }`}
                          >
                            {statusText}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const phoneVal = resolveStudentPhone(s);
                      if (!phoneVal.valid || !phoneVal.normalizedLocal)
                        return null;
                      const quickMsg = `আসসালামু আলাইকুম। ${profile?.school?.name || "বিদ্যালয়"} থেকে ${CLASS_NAMES[s.classId]}-এর শিক্ষার্থী ${s.name} (রোল ${toBn(s.roll)}) সম্পর্কে যোগাযোগ করছি।`;
                      return (
                        <>
                          <a
                            href={`tel:${phoneVal.normalizedLocal}`}
                            className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-gray-800 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700 whitespace-nowrap"
                          >
                            কল
                          </a>
                          {phoneVal.whatsappNumber && (
                            <a
                              href={buildWhatsAppLink(
                                phoneVal.whatsappNumber,
                                quickMsg,
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${s.name} অভিভাবককে WhatsApp`}
                              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-whatsapp hover:opacity-90 text-white text-xs font-semibold whitespace-nowrap"
                            >
                              <WhatsAppIcon size={13} />
                              <span>WA</span>
                            </a>
                          )}
                          <a
                            href={buildDeviceSmsLink(
                              phoneVal.normalizedLocal,
                              quickMsg,
                            )}
                            aria-label={`${s.name} অভিভাবককে SMS`}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl border border-bd-green-700/30 bg-emerald-50 dark:bg-emerald-950/50 text-bd-green-900 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap"
                          >
                            <SmsIcon size={13} />
                            <span>SMS</span>
                          </a>
                        </>
                      );
                    })()}
                    <StudentDocShortcuts
                      classId={s.classId}
                      studentId={s.id}
                      compact
                    />
                    <Link
                      to={`/app/report-card?classId=${s.classId}&studentId=${encodeURIComponent(s.id)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-semibold transition-all shadow-xs whitespace-nowrap"
                    >
                      <span>ফলাফল কার্ড</span>
                      <span>→</span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
