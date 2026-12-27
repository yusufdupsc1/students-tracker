import { useMemo, useState } from "react";
import type { Role } from "../../auth/policy";
import { bnToEn, toBn } from "../../lib/numerals";
import { ShieldCheckIcon } from "../atoms";

export interface AuditLogEntry {
  readonly id?: number | undefined;
  readonly schoolId: string;
  readonly actorId: string;
  readonly actorRole: Role;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId?: string | undefined;
  readonly classId?: number | undefined;
  readonly timestamp: string;
}

export interface AuditActorSummary {
  readonly id: string;
  readonly fullName: string;
  readonly role: Role;
}

export interface AdminAuditLogPanelProps {
  readonly logs: readonly AuditLogEntry[];
  readonly users: readonly AuditActorSummary[];
}

type CategoryFilter =
  "all" | "student" | "marks" | "attendance" | "user" | "system";

const ROLE_BN: Record<Role, string> = {
  admin: "অ্যাডমিন",
  head_teacher: "প্রধান শিক্ষক",
  teacher: "শিক্ষক",
  viewer: "দর্শক",
};

const RESOURCE_BN: Record<string, string> = {
  student: "শিক্ষার্থী",
  students: "শিক্ষার্থী",
  marks: "নম্বর",
  mark: "নম্বর",
  attendance: "উপস্থিতি",
  fln: "FLN",
  fln_phase: "FLN",
  mtr: "MTR",
  mtr_record: "MTR",
  user: "ব্যবহারকারী",
  users: "ব্যবহারকারী",
  school: "বিদ্যালয়",
  class: "শ্রেণি",
  classes: "শ্রেণি",
  grading_scale: "গ্রেড স্কেল",
  backup: "ব্যাকআপ",
  import: "ইমপোর্ট",
  sync: "সিঙ্ক",
};

const ACTION_BN: Record<string, string> = {
  create: "তৈরি",
  insert: "যোগ",
  update: "হালনাগাদ",
  upsert: "সংরক্ষণ",
  delete: "মুছে ফেলা",
  remove: "অপসারণ",
  approve: "অনুমোদন",
  sync: "সিঙ্ক",
  import: "ইমপোর্ট",
  export: "এক্সপোর্ট",
  restore: "রিস্টোর",
  promote: "পদোন্নতি",
  reset: "রিসেট",
};

function classifyLog(resourceType: string): CategoryFilter {
  const r = resourceType.toLowerCase();
  if (r.includes("student")) return "student";
  if (r.includes("mark") || r.includes("fln") || r.includes("mtr")) {
    return "marks";
  }
  if (r.includes("attendance")) return "attendance";
  if (r.includes("user") || r.includes("auth") || r.includes("role")) {
    return "user";
  }
  return "system";
}

function formatAuditTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return toBn(iso.slice(0, 19).replace("T", " "));
  }
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return toBn(`${dd}/${mm}/${yyyy} • ${hh}:${min}`);
}

function labelResource(resourceType: string): string {
  return RESOURCE_BN[resourceType.toLowerCase()] ?? resourceType;
}

function labelAction(action: string): string {
  const lower = action.toLowerCase();
  if (ACTION_BN[lower]) return ACTION_BN[lower];
  for (const [key, label] of Object.entries(ACTION_BN)) {
    if (lower.includes(key)) return label;
  }
  return action;
}

/**
 * Searchable, filterable Bengali Security & Activity Audit Log panel for the Admin Cockpit.
 */
export function AdminAuditLogPanel({ logs, users }: AdminAuditLogPanelProps) {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [query, setQuery] = useState("");

  const userMap = useMemo(() => {
    const map = new Map<string, AuditActorSummary>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const counts = useMemo(() => {
    const c: Record<CategoryFilter, number> = {
      all: logs.length,
      student: 0,
      marks: 0,
      attendance: 0,
      user: 0,
      system: 0,
    };
    for (const log of logs) {
      c[classifyLog(log.resourceType)] += 1;
    }
    return c;
  }, [logs]);

  const filtered = useMemo(() => {
    const q = bnToEn(query).trim().toLowerCase();
    return logs.filter((log) => {
      if (category !== "all" && classifyLog(log.resourceType) !== category) {
        return false;
      }
      if (!q) return true;
      const actor = userMap.get(log.actorId);
      const haystack = [
        actor?.fullName ?? "",
        ROLE_BN[log.actorRole] ?? log.actorRole,
        labelResource(log.resourceType),
        log.resourceType,
        labelAction(log.action),
        log.action,
        log.resourceId ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [logs, category, query, userMap]);

  function handleExportJson() {
    if (typeof document === "undefined" || logs.length === 0) return;
    const blob = new Blob([JSON.stringify(logs, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bdgps-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const chips: Array<{ id: CategoryFilter; label: string }> = [
    { id: "all", label: "সব" },
    { id: "student", label: "শিক্ষার্থী" },
    { id: "marks", label: "নম্বর/FLN" },
    { id: "attendance", label: "উপস্থিতি" },
    { id: "user", label: "ব্যবহারকারী" },
    { id: "system", label: "সিস্টেম" },
  ];

  return (
    <section
      id="admin-audit-log-panel"
      aria-label="নিরাপত্তা ও কার্যক্রম অডিট লগ"
      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-heading font-extrabold text-slate-900 dark:text-slate-100">
              নিরাপত্তা ও কার্যক্রম অডিট লগ
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-0.5 text-micro font-bold text-slate-800 dark:text-slate-200 tabular-nums">
              <ShieldCheckIcon size={12} />
              {toBn(logs.length)} রেকর্ড
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            ব্যবহারকারী, শিক্ষার্থী, নম্বর ও সিস্টেম পরিবর্তনের অপরিবর্তনীয় রেকর্ড
          </p>
        </div>

        <button
          type="button"
          disabled={logs.length === 0}
          onClick={handleExportJson}
          className="min-h-[40px] shrink-0 inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          অডিট লগ (JSON)
        </button>
      </div>

      {/* Filter Pills & Search */}
      <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/30 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => {
            const active = category === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(chip.id)}
                className={`min-h-[36px] inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold border whitespace-nowrap ${
                  active
                    ? "bg-bd-green-800 text-white border-bd-green-800"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-micro font-bold tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                  }`}
                >
                  {toBn(counts[chip.id])}
                </span>
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ব্যবহারকারী, কাজ বা রিসোর্স খুঁজুন…"
          aria-label="অডিট লগ অনুসন্ধান"
          className="w-full lg:w-60 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-bd-green-700 focus:outline-none focus:ring-2 focus:ring-bd-green-700/20"
        />
      </div>

      {/* Audit Entries */}
      <div className="p-4 sm:p-5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/30 py-7 px-4 text-center space-y-1">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {logs.length === 0
                ? "এখনও কোনো নিরাপত্তা অডিট লগ রেকর্ড হয়নি"
                : "এই ফিল্টারে কোনো অডিট লগ পাওয়া যায়নি।"}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              শিক্ষার্থী, নম্বর, উপস্থিতি, ব্যাকআপ বা ব্যবহারকারী পরিবর্তনের প্রতিটি
              কার্যক্রম এখানে স্বয়ংক্রিয়ভাবে সংরক্ষিত হবে।
            </p>
          </div>
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
            {filtered.map((log) => {
              const actor = userMap.get(log.actorId);
              const actorLabel = actor
                ? `${actor.fullName} (${ROLE_BN[log.actorRole] ?? log.actorRole})`
                : (ROLE_BN[log.actorRole] ?? log.actorRole);
              return (
                <div
                  key={
                    log.id ?? `${log.actorId}-${log.timestamp}-${log.action}`
                  }
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-300 px-2 py-0.5 font-bold">
                        {labelResource(log.resourceType)}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {labelAction(log.action)}
                      </span>
                      {log.resourceId && (
                        <span className="font-mono text-micro text-slate-500 dark:text-slate-400">
                          #{log.resourceId.slice(0, 12)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                      সম্পাদনকারী: {actorLabel}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-sans font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
                    {formatAuditTimestamp(log.timestamp)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
