import { useMemo, useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import {
  DataEntryIcon,
  PrinterIcon,
  CheckCircleIcon,
  ArrowLeftIcon,
  AlertCircleIcon,
} from "../components/Icons";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)]);
}

type SubjectTab = "bangla" | "math" | "english";

interface SubTaskDef {
  key: string;
  label: string;
  maxScore: number;
}

export const SUBTASKS_BANGLA: SubTaskDef[] = [
  { key: "বর্ণ-ধ্বনি শনাক্তকরণ", label: "বর্ণ-ধ্বনি শনাক্তকরণ", maxScore: 100 },
  { key: "পরিচিত শব্দ পঠন", label: "পরিচিত শব্দ পঠন", maxScore: 10 },
  { key: "নন-ওয়ার্ড ডিকোডিং", label: "নন-ওয়ার্ড ডিকোডিং", maxScore: 10 },
  {
    key: "মৌখিক সাবলীলতা (cwpm)",
    label: "মৌখিক সাবলীলতা (cwpm)",
    maxScore: 60,
  },
  { key: "পঠন-বোধগম্যতা", label: "পঠন-বোধগম্যতা", maxScore: 5 },
  { key: "শ্রবণ-বোধগম্যতা (0/1)", label: "শ্রবণ-বোধগম্যতা", maxScore: 1 },
  { key: "শব্দভান্ডার", label: "শব্দভান্ডার", maxScore: 5 },
  { key: "তুক লিখন", label: "তুক লিখন (Copy Writing)", maxScore: 10 },
  { key: "বাক্য গঠন", label: "বাক্য গঠন", maxScore: 5 },
  { key: "কবিতা পাঠ", label: "কবিতা পাঠ", maxScore: 5 },
];

export const SUBTASKS_MATH: SubTaskDef[] = [
  { key: "সংখ্যা শনাক্তকরণ", label: "সংখ্যা শনাক্তকরণ", maxScore: 20 },
  { key: "সংখ্যার তুলনা", label: "সংখ্যার তুলনা", maxScore: 10 },
  { key: "অনুপস্থিত সংখ্যা/প্যাটার্ন", label: "অনুপস্থিত সংখ্যা/প্যাটার্ন", maxScore: 5 },
  { key: "যোগ দক্ষতা", label: "যোগ দক্ষতা", maxScore: 15 },
  { key: "বিয়োগ দক্ষতা", label: "বিয়োগ দক্ষতা", maxScore: 15 },
  { key: "স্থানীয় মান", label: "স্থানীয় মান", maxScore: 8 },
  { key: "শব্দ সমস্যা", label: "শব্দ সমস্যা/সমাধান", maxScore: 5 },
  { key: "গুণন দক্ষতা", label: "গুণন দক্ষতা", maxScore: 10 },
  { key: "ভাগ দক্ষতা", label: "ভাগ দক্ষতা", maxScore: 10 },
  { key: "জ্যামিতি আকার শনাক্তকরণ", label: "জ্যামিতি আকার শনাক্তকরণ", maxScore: 5 },
];

export const SUBTASKS_ENGLISH: SubTaskDef[] = [
  { key: "Letter Knowledge", label: "Letter Knowledge", maxScore: 52 },
  { key: "Familiar Word Reading", label: "Familiar Words", maxScore: 10 },
  { key: "Nonword Reading", label: "Nonword Reading", maxScore: 10 },
  {
    key: "Oral Reading Fluency (cwpm)",
    label: "Oral Fluency (cwpm)",
    maxScore: 50,
  },
  { key: "Reading Comprehension", label: "Reading Comprehension", maxScore: 5 },
  {
    key: "Listening Comprehension (0/1)",
    label: "Listening Comp",
    maxScore: 1,
  },
  { key: "Vocabulary", label: "Vocabulary", maxScore: 5 },
  {
    key: "Letter Sound Knowledge",
    label: "Letter Sound Knowledge",
    maxScore: 26,
  },
  { key: "Spelling", label: "Spelling", maxScore: 10 },
  { key: "Sentence Reading", label: "Sentence Reading", maxScore: 5 },
];

const CLASS_NAMES = [
  { id: 1, name: "প্রথম" },
  { id: 2, name: "দ্বিতীয়" },
  { id: 3, name: "তৃতীয়" },
  { id: 4, name: "চতুর্থ" },
  { id: 5, name: "পঞ্চম" },
];

export default function FLNRubricEntry() {
  const { profile } = useAuth();
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id;
  const [searchParams] = useSearchParams();

  const urlClassId = searchParams.get("classId");
  const urlSubject = (searchParams.get("subject") as SubjectTab) || "bangla";
  const urlPhase =
    (searchParams.get("phase") as "baseline" | "midline" | "endline") ||
    "baseline";

  const [classId, setClassId] = useState<number | null>(
    urlClassId ? Number(urlClassId) : null,
  );
  const [activeSubject, setActiveSubject] = useState<SubjectTab>(urlSubject);
  const [phase, setPhase] = useState<"baseline" | "midline" | "endline">(
    urlPhase,
  );
  const [edits, setEdits] = useState<Record<string, Record<string, number>>>(
    {},
  );
  const [saving, setSaving] = useState<boolean>(false);
  const [saved, setSaved] = useState<boolean>(false);

  const school = useLiveQuery(() => db.school.get("school"));
  const classes = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).toArray()
        : db.classes.toArray(),
    [schoolId],
  );
  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students.where("schoolId").equals(schoolId).toArray()
        : db.students.toArray(),
    [schoolId],
  );
  const flnRecords = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );

  const subtasks = useMemo(() => {
    if (activeSubject === "bangla") return SUBTASKS_BANGLA;
    if (activeSubject === "math") return SUBTASKS_MATH;
    return SUBTASKS_ENGLISH;
  }, [activeSubject]);

  const clsStudents = useMemo(() => {
    if (!students || classId == null) return [];
    return students
      .filter((s) => s.classId === classId)
      .sort((a, b) => (a.roll || 0) - (b.roll || 0));
  }, [students, classId]);

  // Pre-populate edits from saved FLN records
  useEffect(() => {
    const next: Record<string, Record<string, number>> = {};
    if (classId != null && students && flnRecords) {
      for (const s of clsStudents) {
        const id = `${classId}_${s.roll}_${phase}_${activeSubject}`;
        const rec = (flnRecords ?? []).find((r) => r.id === id);
        if (rec && rec.scores) {
          next[s.id] = {};
          for (const [k, v] of Object.entries(rec.scores)) {
            if (v != null) next[s.id]![k] = v;
          }
        }
      }
    }
    setEdits(next);
  }, [classId, students, flnRecords, activeSubject, phase]);

  // Sync URL params when state changes
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (classId != null) params.set("classId", String(classId));
    params.set("subject", activeSubject);
    params.set("phase", phase);
    void history.replaceState(null, "", `?${params.toString()}`);
  }, [classId, activeSubject, phase, searchParams]);

  async function saveAllScores() {
    if (!classId || !schoolId) return;
    setSaving(true);
    for (const s of clsStudents) {
      const studentEdits = edits[s.id];
      if (!studentEdits || Object.keys(studentEdits).length === 0) continue;
      const id = `${classId}_${s.roll}_${phase}_${activeSubject}`;
      const existing = (flnRecords ?? []).find((r) => r.id === id);
      const scores: Record<string, number | null> = {
        ...(existing?.scores ?? {}),
      };
      for (const [k, v] of Object.entries(studentEdits)) {
        scores[k] = v;
      }
      await db.flnPhases.put({
        id,
        schoolId,
        studentId: s.id,
        classId,
        roll: s.roll,
        phase,
        subject: activeSubject,
        scores,
        updatedAt: new Date().toISOString(),
      });
    }
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  const allEntered = clsStudents.every((s) => {
    const studentEdits = edits[s.id];
    if (!studentEdits) return false;
    return subtasks.every((st) => studentEdits[st.key] != null);
  });

  const enteredCount = clsStudents.reduce((acc, s) => {
    const studentEdits = edits[s.id];
    if (!studentEdits) return acc;
    return acc + subtasks.filter((st) => studentEdits[st.key] != null).length;
  }, 0);

  const totalExpected = clsStudents.length * subtasks.length;

  if (!school) {
    return <p className="text-gray-500 p-4">লোড হচ্ছে…</p>;
  }

  const subjectLabel =
    activeSubject === "bangla"
      ? "বাংলা"
      : activeSubject === "math"
        ? "গণিত"
        : "ইংরেজি";
  const phaseLabel =
    phase === "baseline"
      ? "বেইজলাইন"
      : phase === "midline"
        ? "মিডলাইন"
        : "এন্ডলাইন";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 no-print">
        <div>
          <Link
            to="/app/data-entry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-sm transition-all"
          >
            <ArrowLeftIcon className="w-4 h-4 text-gray-500" />
            <span>এন্ট্রি ককপিটে ফিরে যান</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 tracking-tight mt-2">
            FLN রুব্রিক নম্বর এন্ট্রি
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {school?.name || "বিদ্যালয়"} • {subjectLabel} • {phaseLabel} • শ্রেণি{" "}
            {classId ?? ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15 transition-all print:hidden"
          >
            <PrinterIcon className="w-4 h-4" />
            <span>প্রিন্ট করুন</span>
          </button>
          <Link
            to="/app/skill-gap"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-sm transition-all print:hidden"
          >
            <DataEntryIcon className="w-4 h-4 text-gray-500" />
            <span>স্কিল-গ্যাপ হিটম্যাপ দেখুন</span>
          </Link>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="glass-card p-4 border border-gray-200/80 bg-white">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>শ্রেণি</span>
            <DataEntryIcon size={15} className="text-slate-600" />
          </div>
          <div className="text-2xl font-heading font-bold text-gray-900 mt-1">
            {classId ? CLASS_NAMES.find((c) => c.id === classId)?.name : "—"}
          </div>
        </div>
        <div className="glass-card p-4 border border-emerald-100 bg-emerald-50/40">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
            <span>বিষয়</span>
            <CheckCircleIcon size={15} className="text-emerald-700" />
          </div>
          <div className="text-2xl font-heading font-bold text-emerald-900 mt-1">
            {subjectLabel}
          </div>
        </div>
        <div className="glass-card p-4 border border-amber-100 bg-amber-50/40">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
            <span>পর্যায়</span>
            <AlertCircleIcon size={15} className="text-amber-700" />
          </div>
          <div className="text-2xl font-heading font-bold text-amber-950 mt-1">
            {phaseLabel}
          </div>
        </div>
        <div className="glass-card p-4 border border-blue-100 bg-blue-50/40 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
            <span>এন্ট্রি পূর্ণতা</span>
            <DataEntryIcon size={15} className="text-blue-700" />
          </div>
          <div className="text-2xl font-heading font-bold text-blue-900 mt-1">
            {totalExpected > 0
              ? toBn(Math.round((enteredCount / totalExpected) * 100))
              : "0"}
            %
          </div>
          <div className="w-full bg-blue-200/80 rounded-full h-1.5 mt-2 overflow-hidden">
            <div
              className="bg-blue-600 h-1.5 rounded-full transition-all duration-500"
              style={{
                width: `${totalExpected > 0 ? (enteredCount / totalExpected) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="glass-card p-4 border border-gray-200/80 bg-white rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            বিষয়:
          </span>
          {[
            { id: "bangla", label: "বাংলা রুব্রিক" },
            { id: "math", label: "গণিত রুব্রিক" },
            { id: "english", label: "ইংরেজি রুব্রিক" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSubject(tab.id as SubjectTab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeSubject === tab.id
                  ? "bg-bd-green-800 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-100 border border-gray-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            পর্যায়:
          </span>
          {[
            { id: "baseline", label: "বেইজলাইন" },
            { id: "midline", label: "মিডলাইন" },
            { id: "endline", label: "এন্ডলাইন" },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPhase(p.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                phase === p.id
                  ? "bg-bd-green-800 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-100 border border-gray-200"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            শ্রেণি:
          </span>
          <select
            value={classId ?? ""}
            onChange={(e) =>
              setClassId(e.target.value ? Number(e.target.value) : null)
            }
            className="glass-input px-3 py-2 rounded-xl text-sm font-medium border-bd-green-300 bg-white"
            disabled={!classes || classes.length === 0}
          >
            <option value="">শ্রেণি বেছে নিন</option>
            {classes?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Entry Grid */}
      {classId == null ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <DataEntryIcon className="w-16 h-16 text-gray-300 mb-4" />
          <h2 className="text-lg font-heading font-bold text-gray-900 mb-2">
            একটি শ্রেণি নির্বাচন করুন
          </h2>
          <p className="text-gray-500 max-w-md">
            উপরে ড্রপডাউন থেকে শ্রেণি বেছে নেওয়ার পর শিক্ষার্থীদের FLN রুব্রিক নম্বর
            এন্ট্রি করতে পারবেন।
          </p>
        </div>
      ) : clsStudents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <AlertCircleIcon className="w-12 h-12 text-amber-500 mb-4" />
          <h2 className="text-lg font-heading font-bold text-gray-900 mb-2">
            এই শ্রেণিতে কোনো শিক্ষার্থী নেই
          </h2>
          <p className="text-gray-500 max-w-md">
            প্রথমে{" "}
            <Link to="/app/data-entry" className="text-amber-600 underline">
              ডেটা এন্ট্রি ককপিটে
            </Link>{" "}
            গিয়ে শিক্ষার্থী যোগ করুন, তারিখে ফিরে এসে নম্বর এন্ট্রি করুন।
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-center border-collapse text-sm border border-gray-200 rounded-xl overflow-hidden">
            <thead className="bg-bd-green-800 text-white sticky top-0 z-10">
              <tr>
                <th className="py-3 px-3 text-left font-semibold min-w-[120px]">
                  শিক্ষার্থী (রোল)
                </th>
                {subtasks.map((st) => (
                  <th
                    key={st.key}
                    className="py-3 px-2 font-semibold min-w-[90px]"
                  >
                    <div className="text-[10px]">{st.label}</div>
                    <div className="text-[9px] opacity-80 mt-0.5">
                      ↻{st.maxScore}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-2 font-semibold">মোট</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {clsStudents.map((s) => {
                const studentEdits = edits[s.id] ?? {};
                const subtaskRows = subtasks.map((st) => {
                  const val = studentEdits[st.key] ?? "";
                  return (
                    <td key={st.key} className="py-2 px-1">
                      <input
                        type="number"
                        min={0}
                        max={st.maxScore}
                        step={1}
                        value={val}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setEdits((prev) => {
                            const byStudent = { ...(prev[s.id] ?? {}) };
                            if (e.target.value === "") {
                              delete byStudent[st.key];
                            } else {
                              byStudent[st.key] = Math.min(
                                Math.max(v, 0),
                                st.maxScore,
                              );
                            }
                            return { ...prev, [s.id]: byStudent };
                          });
                        }}
                        className="w-full px-1.5 py-1 text-xs text-center rounded border border-gray-300 focus:border-bd-green-600 focus:ring-1 focus:ring-bd-green-600 outline-none"
                        aria-label={`${s.name} — ${st.label}`}
                      />
                    </td>
                  );
                });
                const total = Object.values(studentEdits).reduce(
                  (a, b) => a + b,
                  0,
                );
                return (
                  <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                    <td className="py-2 px-3 text-left font-medium text-gray-900">
                      <div>{s.name}</div>
                      <div className="text-[11px] text-gray-500">
                        রোল {s.roll}
                      </div>
                    </td>
                    {subtaskRows}
                    <td className="py-2 px-2 font-bold text-bd-green-800 bg-gray-50">
                      {total}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Save Bar */}
      {classId != null && clsStudents.length > 0 && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-3 bg-bd-green-50 border border-bd-green-200 rounded-xl">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <span>
              {enteredCount} / {totalExpected} নম্বর এন্ট্রি করা হয়েছে
            </span>
            {allEntered && (
              <span className="text-emerald-700 font-bold">
                <CheckCircleIcon size={14} /> সব সম্পন্ন
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {saved && (
              <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircleIcon size={12} /> সংরক্ষিত
              </span>
            )}
            <button
              onClick={saveAllScores}
              disabled={saving || enteredCount === 0}
              className={`px-5 py-2 rounded-xl text-sm font-bold transition-all ${
                saving || enteredCount === 0
                  ? "opacity-50 cursor-not-allowed bg-gray-200 text-gray-500"
                  : "bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15"
              }`}
            >
              {saving ? "সংরক্ষণ হচ্ছে…" : "সব নম্বর সংরক্ষণ করুন"}
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 text-xs text-gray-400 text-center print:hidden">
        ডেটা লোকাল IndexedDB-তে সংরক্ষিত — স্কিল-গ্যাপ হিটম্যাপ ও রিপোর্ট কার্ডে সঙ্গে
        সঙ্গে প্রতিফলিত হবে।
      </div>
    </div>
  );
}
