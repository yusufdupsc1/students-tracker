import { useMemo, useState } from "react";
import type { Actor } from "../../auth/policy";
import { useAdminDatabaseStudio } from "../../hooks/useAdminDatabaseStudio";
import { downloadBackup } from "../../lib/backup";
import { bnToEn, toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";
import { CheckIcon, ShieldCheckIcon, TrashIcon } from "../atoms";

type StudioTable = "students" | "attendance" | "flnPhases" | "mtrRecords";
type TermResetScope = "term1" | "term2" | "term3" | "all";

export interface AdminDatabaseStudioProps {
  readonly actor: Actor | null | undefined;
  readonly classes: readonly ClassConfig[];
}

interface StudioRow {
  readonly id: string;
  readonly classId: number;
  readonly title: string;
  readonly subtitle: string;
  readonly meta: string;
  readonly searchBlob: string;
  readonly studentRef?: Student | undefined;
}

const SELECT_CHEVRON = (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400"
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

function countStudentMarks(s: Student): number {
  const t1 = Object.keys(s.termMarks?.term1 ?? s.marks ?? {}).length;
  const t2 = Object.keys(s.termMarks?.term2 ?? {}).length;
  const t3 = Object.keys(s.termMarks?.term3 ?? {}).length;
  return t1 + t2 + t3;
}

/**
 * Admin-only Database Studio for selective manual edits, term marks resets, and bulk deletes.
 */
export function AdminDatabaseStudio({
  actor,
  classes,
}: AdminDatabaseStudioProps) {
  const studio = useAdminDatabaseStudio(actor);
  const [table, setTable] = useState<StudioTable>("students");
  const [classFilter, setClassFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [termScope, setTermScope] = useState<TermResetScope>("term1");
  const [confirmAction, setConfirmAction] = useState<
    "delete" | "reset_marks" | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  // Inline quick-edit state for a student row
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRoll, setEditRoll] = useState("");
  const [editPhone, setEditPhone] = useState("");

  const classMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of classes) map.set(c.id, c.name);
    return map;
  }, [classes]);

  const allRows: StudioRow[] = useMemo(() => {
    if (table === "students") {
      return studio.students.map((s) => {
        const cls = classMap.get(s.classId) ?? `শ্রেণি ${toBn(s.classId)}`;
        const markCount = countStudentMarks(s);
        return {
          id: s.id,
          classId: s.classId,
          title: `${s.name} (রোল ${toBn(s.roll)})`,
          subtitle: `${cls}${s.guardianPhone ? ` • ফোন: ${toBn(s.guardianPhone)}` : ""}`,
          meta: `নম্বর এন্ট্রি: ${toBn(markCount)} টি`,
          searchBlob: `${s.name} ${s.roll} ${cls} ${s.guardianPhone ?? ""} ${s.id}`,
          studentRef: s,
        };
      });
    }
    if (table === "attendance") {
      const label = (st: string) =>
        st === "present" ? "উপস্থিত" : st === "absent" ? "অনুপস্থিত" : "ছুটি";
      return studio.attendance.map((a) => {
        const cls = classMap.get(a.classId) ?? `শ্রেণি ${toBn(a.classId)}`;
        return {
          id: a.id,
          classId: a.classId,
          title: `তারিখ: ${toBn(a.date)} • ${cls}`,
          subtitle: `আইডি: ${a.studentId} • অবস্থা: ${label(a.status)}`,
          meta: a.updatedAt ? toBn(a.updatedAt.slice(0, 10)) : label(a.status),
          searchBlob: `${a.date} ${cls} ${a.studentId} ${a.status} ${a.id}`,
        };
      });
    }
    if (table === "flnPhases") {
      return studio.flnPhases.map((f) => {
        const cls = classMap.get(f.classId) ?? `শ্রেণি ${toBn(f.classId)}`;
        return {
          id: f.id,
          classId: f.classId,
          title: `FLN ${f.phase} • ${cls}`,
          subtitle: `শিক্ষার্থী আইডি: ${f.studentId}`,
          meta: f.updatedAt ? toBn(f.updatedAt.slice(0, 10)) : "",
          searchBlob: `${f.phase} ${cls} ${f.studentId} ${f.id}`,
        };
      });
    }
    return studio.mtrRecords.map((m) => {
      const cls = classMap.get(m.classId) ?? `শ্রেণি ${toBn(m.classId)}`;
      return {
        id: m.id,
        classId: m.classId,
        title: `MTR রোল ${toBn(m.roll)} • ${cls}`,
        subtitle: `আইডি: ${m.studentId} • ${m.phase ?? "মূল্যায়ন"}`,
        meta: m.updatedAt ? toBn(m.updatedAt.slice(0, 10)) : "",
        searchBlob: `${m.phase ?? ""} ${m.roll} ${cls} ${m.studentId} ${m.id}`,
      };
    });
  }, [
    table,
    studio.students,
    studio.attendance,
    studio.flnPhases,
    studio.mtrRecords,
    classMap,
  ]);

  const filteredRows = useMemo(() => {
    const q = bnToEn(query).trim().toLowerCase();
    return allRows.filter((row) => {
      if (classFilter !== "all" && String(row.classId) !== classFilter) {
        return false;
      }
      if (!q) return true;
      return row.searchBlob.toLowerCase().includes(q);
    });
  }, [allRows, classFilter, query]);

  const activeSelectedIds = useMemo(() => {
    const validIds = new Set(allRows.map((r) => r.id));
    const next = new Set<string>();
    for (const id of selectedIds) {
      if (validIds.has(id)) next.add(id);
    }
    return next;
  }, [allRows, selectedIds]);

  const allVisibleSelected =
    filteredRows.length > 0 &&
    filteredRows.every((r) => activeSelectedIds.has(r.id));

  function switchTable(next: StudioTable) {
    setTable(next);
    setSelectedIds(new Set());
    setConfirmAction(null);
    setEditingId(null);
    setFeedback(null);
  }

  function toggleRow(id: string) {
    setConfirmAction(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setConfirmAction(null);
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const r of filteredRows) next.delete(r.id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const r of filteredRows) next.add(r.id);
        return next;
      });
    }
  }

  function beginEditStudent(student: Student) {
    setEditingId(student.id);
    setEditName(student.name);
    setEditRoll(String(student.roll));
    setEditPhone(student.guardianPhone ?? "");
    setFeedback(null);
  }

  async function saveEditStudent(studentId: string) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const parsedRoll = Number(bnToEn(editRoll));
      await studio.updateStudent(studentId, {
        name: editName,
        roll:
          Number.isFinite(parsedRoll) && parsedRoll > 0
            ? parsedRoll
            : undefined,
        guardianPhone: bnToEn(editPhone),
      });
      setEditingId(null);
      setFeedback({
        tone: "success",
        text: "শিক্ষার্থীর তথ্য আপডেট ও সিঙ্ক কিউতে যুক্ত হয়েছে ✓",
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "আপডেট ব্যর্থ হয়েছে।",
      });
    } finally {
      setBusy(false);
    }
  }

  async function executeBulkDelete() {
    if (busy || activeSelectedIds.size === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await studio.bulkDelete(table, Array.from(activeSelectedIds));
      setSelectedIds(new Set());
      setConfirmAction(null);
      setFeedback({
        tone: "success",
        text: `${toBn(res.deletedCount)}টি রেকর্ড মুছে ফেলা হয়েছে এবং অডিট লগ ও সিঙ্ক কিউতে যুক্ত হয়েছে ✓`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "ডিলিট ব্যর্থ হয়েছে।",
      });
    } finally {
      setBusy(false);
    }
  }

  async function executeTermReset() {
    if (busy || activeSelectedIds.size === 0 || table !== "students") return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await studio.clearStudentTerms(
        Array.from(activeSelectedIds),
        termScope,
      );
      setSelectedIds(new Set());
      setConfirmAction(null);
      setFeedback({
        tone: "success",
        text: `${toBn(res.updatedCount)}জন শিক্ষার্থীর নির্বাচিত প্রান্তিক নম্বর রিসেট হয়েছে ✓`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "নম্বর রিসেট ব্যর্থ হয়েছে।",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickBackup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      await downloadBackup();
      setFeedback({
        tone: "success",
        text: "সম্পূর্ণ ডেটাবেস ব্যাকআপ ডাউনলোড হয়েছে ✓",
      });
    } finally {
      setBackupBusy(false);
    }
  }

  const tabs: Array<{ id: StudioTable; label: string; count: number }> = [
    { id: "students", label: "শিক্ষার্থী ও নম্বর", count: studio.students.length },
    { id: "attendance", label: "উপস্থিতি", count: studio.attendance.length },
    { id: "flnPhases", label: "FLN রেকর্ড", count: studio.flnPhases.length },
    { id: "mtrRecords", label: "MTR রেকর্ড", count: studio.mtrRecords.length },
  ];

  return (
    <section
      id="admin-database-studio"
      aria-label="অ্যাডমিন ডেটাবেস স্টুডিও"
      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-indigo-50/70 via-white to-emerald-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-heading font-extrabold text-slate-900 dark:text-slate-100">
              অ্যাডমিন ডেটাবেস স্টুডিও (ম্যানুয়াল এডিট ও ডিলিট)
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950/70 border border-indigo-300 dark:border-indigo-700/70 px-2.5 py-0.5 text-micro font-bold text-indigo-900 dark:text-indigo-200">
              <ShieldCheckIcon size={12} />
              অডিট ও অটো-সিঙ্ক সুরক্ষিত
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            নতুন শিক্ষাবর্ষ বা ফলাফলের গরমিল ঠিক করতে যেকোনো টেবিল থেকে সিলেক্টিভ
            এডিট, প্রান্তিক নম্বর রিসেট বা বাল্ক ডিলিট করুন।
          </p>
        </div>

        <button
          type="button"
          disabled={backupBusy}
          onClick={() => void handleQuickBackup()}
          className="min-h-[44px] shrink-0 inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 disabled:opacity-50 whitespace-nowrap"
        >
          {backupBusy ? "ব্যাকআপ হচ্ছে…" : "আগে ব্যাকআপ নিন (.json)"}
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`mx-4 sm:mx-5 mt-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-semibold ${
            feedback.tone === "success"
              ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200"
              : "border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Table Switcher & Filters */}
      <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800/80 space-y-3 bg-slate-50/70 dark:bg-slate-950/30">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const active = table === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => switchTable(t.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border whitespace-nowrap ${
                  active
                    ? "bg-bd-green-800 text-white border-bd-green-800"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-micro font-bold tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                  }`}
                >
                  {toBn(t.count)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                disabled={filteredRows.length === 0}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded accent-bd-green-700"
              />
              <span>সব নির্বাচন ({toBn(filteredRows.length)})</span>
            </label>

            <div className="relative inline-flex items-center">
              <select
                aria-label="ডেটাবেস শ্রেণি ফিল্টার"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="appearance-none min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3 pr-9 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="all">সকল শ্রেণি</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
              {SELECT_CHEVRON}
            </div>
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="নাম, রোল, তারিখ বা আইডি খুঁজুন…"
            aria-label="ডেটাবেস রেকর্ড অনুসন্ধান"
            className="w-full sm:w-72 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-2 focus:ring-bd-green-700/20"
          />
        </div>

        {/* Selected Bulk Action Bar */}
        {activeSelectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/40 p-3">
            <span className="text-xs font-extrabold text-amber-950 dark:text-amber-200 tabular-nums">
              নির্বাচিত: {toBn(activeSelectedIds.size)}টি রেকর্ড
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {table === "students" && (
                <>
                  <div className="relative inline-flex items-center">
                    <select
                      aria-label="প্রান্তিক রিসেট নির্বাচন"
                      value={termScope}
                      onChange={(e) =>
                        setTermScope(e.target.value as TermResetScope)
                      }
                      className="appearance-none min-h-[40px] rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 pl-3 pr-9 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <option value="term1">১ম প্রান্তিক নম্বর</option>
                      <option value="term2">২য় প্রান্তিক নম্বর</option>
                      <option value="term3">৩য় প্রান্তিক নম্বর</option>
                      <option value="all">সকল প্রান্তিক নম্বর</option>
                    </select>
                    {SELECT_CHEVRON}
                  </div>

                  {confirmAction !== "reset_marks" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmAction("reset_marks")}
                      className="min-h-[40px] rounded-xl border border-amber-400 dark:border-amber-600 bg-amber-100 dark:bg-amber-900/60 hover:bg-amber-200 dark:hover:bg-amber-900 px-3 py-1.5 text-xs font-bold text-amber-950 dark:text-amber-100"
                    >
                      নম্বর রিসেট করুন
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void executeTermReset()}
                        className="min-h-[40px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-bold"
                      >
                        নিশ্চিত রিসেট
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        থাক
                      </button>
                    </div>
                  )}
                </>
              )}

              {confirmAction !== "delete" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction("delete")}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 text-xs font-bold"
                >
                  <TrashIcon size={14} />
                  <span>নির্বাচিত মুছুন</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void executeBulkDelete()}
                    className="min-h-[40px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white px-3.5 py-1.5 text-xs font-bold"
                  >
                    নিশ্চিত ডিলিট ({toBn(activeSelectedIds.size)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    বাতিল
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Records List */}
      <div className="p-4 sm:p-5">
        {filteredRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/30 py-8 px-4 text-center">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              এই ফিল্টারে কোনো রেকর্ড পাওয়া যায়নি।
            </p>
          </div>
        ) : (
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
            {filteredRows.slice(0, 120).map((row) => {
              const checked = activeSelectedIds.has(row.id);
              const isEditing = editingId === row.id && row.studentRef;
              return (
                <div
                  key={row.id}
                  className={`rounded-2xl border p-3 ${
                    checked
                      ? "border-emerald-500 dark:border-emerald-500/80 bg-emerald-50/50 dark:bg-emerald-950/25"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <label className="min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRow(row.id)}
                        aria-label={`নির্বাচন: ${row.title}`}
                        className="h-4 w-4 rounded accent-bd-green-700"
                      />
                    </label>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                          {row.title}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          {row.meta && (
                            <span className="text-micro font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                              {row.meta}
                            </span>
                          )}
                          {row.studentRef && !isEditing && (
                            <button
                              type="button"
                              onClick={() => beginEditStudent(row.studentRef!)}
                              className="min-h-[32px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-1 text-micro font-bold text-slate-800 dark:text-slate-200"
                            >
                              এডিট
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 break-words">
                        {row.subtitle}
                      </p>

                      {isEditing && (
                        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            aria-label="শিক্ষার্থীর নাম"
                            placeholder="নাম"
                            className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editRoll}
                            onChange={(e) => setEditRoll(e.target.value)}
                            aria-label="রোল নম্বর"
                            placeholder="রোল"
                            className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                          />
                          <input
                            type="tel"
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            aria-label="অভিভাবকের ফোন"
                            placeholder="অভিভাবকের ফোন"
                            className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                          />
                          <div className="sm:col-span-3 flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void saveEditStudent(row.id)}
                              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white px-3.5 py-1.5 text-xs font-bold"
                            >
                              <CheckIcon size={14} />
                              <span>সংরক্ষণ করুন</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              বাতিল
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredRows.length > 120 && (
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
                মোট {toBn(filteredRows.length)}টির মধ্যে প্রথম ১২০টি দেখানো হচ্ছে —
                নির্দিষ্ট রেকর্ড পেতে সার্চ বা শ্রেণি ফিল্টার ব্যবহার করুন।
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
