import { useState, useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { useDebouncedCallback } from "../hooks/useDebouncedCallback";
import { useInFlightAction } from "../hooks/useInFlightAction";
import type {
  School,
  ClassConfig,
  GradingScaleRow,
  SubjectSlot,
} from "../types";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { SchoolSealSignatureCard } from "../components/molecules/SchoolSealSignatureCard";
import { ConfirmDialog } from "../components/molecules/ConfirmDialog";
import { ChangePasswordCard } from "../components/organisms/ChangePasswordCard";
import { can } from "../auth/policy";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import {
  runFactoryResetAuthorized,
  saveClassesAuthorized,
  saveGradingScaleAuthorized,
  saveSchoolProfileAuthorized,
} from "../services";
import { stampSchoolId } from "../lib/schoolScope";
import { clearBrowserCachePreservingData } from "../lib/factoryReset";
import { downloadBackup } from "../lib/backup";
import { reportError } from "../lib/errorReporter";
import { storageStatus, getStorageWarning } from "../lib/persistence";
import { generateId as uid } from "../lib/localAuth";
import { normalizeClassSubjects } from "../lib/classes";
import { validateClassConfig, validateGradingScale } from "../domain";
import {
  MAX_LOGO_DATA_URL_LENGTH,
  validateLogoDataUrl,
} from "../lib/sanitization";
import { TrashIcon, CheckIcon, ShieldCheckIcon } from "../components/atoms";

type ScaleRowLocal = GradingScaleRow & { _uid: string };

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-gray-600 dark:text-slate-300">
        {label}
      </span>
      <input
        type={type}
        className="glass-input mt-1.5"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export default function Settings() {
  const { profile, actor } = useAuth();
  const verifiedActor = resolveVerifiedActor(actor, profile);
  const schoolId =
    verifiedActor?.scope.schoolId || profile?.school?.id || profile?.school_id;
  const canResetSchool =
    verifiedActor !== null &&
    can(verifiedActor, "reset", {
      type: "settings",
      schoolId: verifiedActor.scope.schoolId,
    }).allow;
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const resetAction = useInFlightAction(async () => {
    if (!verifiedActor) return;
    setResetError(null);
    try {
      await runFactoryResetAuthorized(verifiedActor);
      setResetDialogOpen(false);
    } catch (e) {
      reportError(e, "Settings.factoryReset");
      setResetDialogOpen(false);
      setResetError(
        "রিসেট করতে সমস্যা হয়েছে। DevTools → Application → Clear Storage চেষ্টা করুন।",
      );
    }
  });
  const [savedAt, setSavedAt] = useState(0);
  const [storage, setStorage] = useState<{
    usage: number;
    quota: number;
    persisted: boolean;
  } | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const studentCount = useLiveQuery(() => db.students.count(), [], 0);
  const flnPhaseCount = useLiveQuery(() => db.flnPhases.count(), [], 0);
  const mtrRecordCount = useLiveQuery(() => db.mtrRecords.count(), [], 0);
  const snapshotCount = useLiveQuery(() => db.snapshots.count(), [], 0);

  // --- School (single row) — 100% local IndexedDB, no Supabase ---
  const schoolLive = useLiveQuery(() => db.school.get("school"));
  const [school, setSchool] = useState<School | null>(null);
  useEffect(() => {
    if (schoolLive && !school) setSchool(schoolLive);
  }, [schoolLive, school]);

  const saveSchool = useDebouncedCallback((s: School) => {
    if (!verifiedActor) return;
    void saveSchoolProfileAuthorized(verifiedActor, s, {
      expectedVersion: s.version,
    }).then((saved) => {
      setSchool((prev) =>
        prev
          ? { ...prev, version: saved.version, updatedAt: saved.updatedAt }
          : saved,
      );
      setSavedAt(Date.now());
    });
  }, 600);
  const onSchool = (patch: Partial<School>) => {
    if (!school) return;
    const next = { ...school, ...patch };
    setSchool(next);
    saveSchool(next);
  };

  // --- Grading scale (table keyed by minPercent) ---
  const scaleLive = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const [scale, setScale] = useState<ScaleRowLocal[]>([]);
  const scaleHydratedRef = useRef(false);
  useEffect(() => {
    if (scaleLive && !scaleHydratedRef.current) {
      scaleHydratedRef.current = true;
      setScale(scaleLive.map((r) => ({ ...r, _uid: uid() })));
    }
  }, [scaleLive]);

  const saveScale = useDebouncedCallback((rows: ScaleRowLocal[]) => {
    if (!verifiedActor) return;
    const clean = rows.map(({ _uid, ...r }) => r);
    void saveGradingScaleAuthorized(verifiedActor, clean).then(() => {
      setSavedAt(Date.now());
    });
  }, 600);

  const scaleDuplicate = (() => {
    const seen = new Set<number>();
    let dup = false;
    for (const r of scale) {
      if (seen.has(r.minPercent)) dup = true;
      seen.add(r.minPercent);
    }
    return dup;
  })();
  // NOTE: update/remove handlers must validate the NEXT rows, not this
  // render's `scaleValid` — reading the current render's value is a stale
  // closure that either blocks saving a just-fixed scale or saves a
  // just-broken one.
  function rowsValid(rows: ScaleRowLocal[]): boolean {
    const clean = rows.map(({ _uid, ...r }) => r);
    return validateGradingScale(stampSchoolId(clean)).ok;
  }
  const scaleValid = rowsValid(scale);

  const updateScaleRow = (u: string, patch: Partial<ScaleRowLocal>) => {
    const next = scale.map((r) => (r._uid === u ? { ...r, ...patch } : r));
    setScale(next);
    if (rowsValid(next)) saveScale(next);
  };
  const addScaleRow = () => {
    // Pick a minPercent that doesn't collide with an existing row.
    const used = new Set(scale.map((r) => r.minPercent));
    let minPercent = 100;
    while (used.has(minPercent) && minPercent > 0) minPercent--;
    const next = [
      ...scale,
      { _uid: uid(), minPercent, gpa: 0, grade: "N", remark: "" },
    ];
    setScale(next);
    if (rowsValid(next)) saveScale(next);
  };
  const removeScaleRow = (u: string) => {
    const next = scale.filter((r) => r._uid !== u);
    setScale(next);
    if (rowsValid(next)) saveScale(next);
  };

  // --- Per-class subject configuration ---
  const classesLive = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).toArray()
        : db.classes.toArray(),
    [schoolId],
  );
  const [classes, setClasses] = useState<ClassConfig[]>([]);
  useEffect(() => {
    if (classesLive && classes.length === 0) {
      setClasses(
        classesLive.map((cls) => {
          const { subjects, changed } = normalizeClassSubjects(cls.subjects);
          return changed ? { ...cls, subjects } : cls;
        }),
      );
    }
  }, [classesLive, classes.length]);

  const saveClasses = useDebouncedCallback((all: ClassConfig[]) => {
    if (!verifiedActor) return;
    const stamped = stampSchoolId(all);
    const allValid = stamped.every((cls) => validateClassConfig(cls).ok);
    if (!allValid) return;
    void saveClassesAuthorized(verifiedActor, all).then(() => {
      setSavedAt(Date.now());
    });
  }, 600);

  const updateClass = (classId: number, subjects: SubjectSlot[]) => {
    const next = classes.map((c) =>
      c.id === classId ? { ...c, subjects } : c,
    );
    setClasses(next);
    saveClasses(next);
  };
  const updateSubject = (
    classId: number,
    subjId: string,
    patch: Partial<SubjectSlot>,
  ) => {
    const cls = classes.find((c) => c.id === classId);
    if (!cls) return;
    updateClass(
      classId,
      cls.subjects.map((s) => (s.id === subjId ? { ...s, ...patch } : s)),
    );
  };
  const addSubject = (classId: number) => {
    const cls = classes.find((c) => c.id === classId);
    if (!cls || cls.subjects.length >= 8) return;
    const newId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : uid();
    updateClass(classId, [
      ...cls.subjects,
      { id: newId, name: "", fullMarks: 0 },
    ]);
  };
  const removeSubject = (classId: number, subjId: string) => {
    const cls = classes.find((c) => c.id === classId);
    if (!cls) return;
    updateClass(
      classId,
      cls.subjects.filter((s) => s.id !== subjId),
    );
  };

  // --- "saved" indicator ---
  const showSaved = Date.now() - savedAt < 1500;
  useEffect(() => {
    if (!savedAt) return;
    const t = setTimeout(() => setSavedAt(0), 1500);
    return () => clearTimeout(t);
  }, [savedAt]);

  useEffect(() => {
    void storageStatus().then(setStorage);
    void getStorageWarning().then(setStorageWarning);
  }, []);

  const scaleSorted = [...scale].sort((a, b) => b.minPercent - a.minPercent);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-heading font-bold text-bd-green-900">
        সেটিংস
      </h1>

      {/* School info — extended for goal: complete school profile */}
      <section className="glass-card p-6">
        <h2 className="text-lg font-heading font-semibold mb-4 text-bd-green-900">
          স্কুলের তথ্য — প্রোফাইল
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field
            label="স্কুলের নাম"
            value={school?.name ?? ""}
            onChange={(v) => onSchool({ name: v })}
          />
          <Field
            label="প্রধান শিক্ষক"
            value={school?.headTeacherName ?? school?.principalName ?? ""}
            onChange={(v) => onSchool({ headTeacherName: v, principalName: v })}
          />
          <Field
            label="শ্রেণি শিক্ষক"
            value={school?.classTeacherName ?? ""}
            onChange={(v) => onSchool({ classTeacherName: v })}
          />
          <Field
            label="গ্রাম"
            value={school?.village ?? ""}
            onChange={(v) => onSchool({ village: v })}
          />
          <Field
            label="ডাকঘর"
            value={school?.postOffice ?? ""}
            onChange={(v) => onSchool({ postOffice: v })}
          />
          <Field
            label="উপজেলা"
            value={school?.upazila ?? ""}
            onChange={(v) => onSchool({ upazila: v })}
          />
          <Field
            label="জেলা"
            value={school?.district ?? ""}
            onChange={(v) => onSchool({ district: v })}
          />
          <Field
            label="EIIN"
            value={school?.eiin ?? ""}
            onChange={(v) => onSchool({ eiin: v })}
          />
          <Field
            label="স্থাপিত"
            value={school?.establishedYear ?? ""}
            onChange={(v) => onSchool({ establishedYear: v })}
          />
          <Field
            label="ফোন"
            value={school?.phone ?? ""}
            onChange={(v) => onSchool({ phone: v })}
          />
          <Field
            label="ইমেইল"
            value={school?.email ?? ""}
            onChange={(v) => onSchool({ email: v })}
          />
          <Field
            label="শিক্ষাবর্ষ"
            value={school?.academicYear ?? ""}
            onChange={(v) => onSchool({ academicYear: v })}
          />
          <Field
            label="সেশন"
            value={school?.session ?? ""}
            onChange={(v) => onSchool({ session: v })}
          />
        </div>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm font-medium text-gray-600">
              পরীক্ষা টার্ম (কমা দিয়ে আলাদা)
            </span>
            <input
              className="glass-input mt-1.5"
              value={(school?.examTerms ?? []).join(", ")}
              onChange={(e) =>
                onSchool({
                  examTerms: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="প্রান্তিক-১, প্রান্তিক-২, বার্ষিক"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-600">
              শাখা (কমা দিয়ে)
            </span>
            <input
              className="glass-input mt-1.5"
              value={(school?.sections ?? []).join(", ")}
              onChange={(e) =>
                onSchool({
                  sections: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="ক, খ, গ"
            />
          </label>
        </div>
        <p className="mt-4 text-xs text-slate-700 font-medium">
          পরিবর্তন স্বয়ংক্রিয়ভাবে লোকাল ডেটাবেসে সংরক্ষিত — সব ফর্মে (Add Student,
          Report) প্রতিফলিত হয়।
        </p>
      </section>

      {/* Grading scale */}
      <section className="glass-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-lg font-heading font-semibold text-bd-green-900 dark:text-emerald-300">
            গ্রেড স্কেল
          </h2>
          <button
            type="button"
            className="btn-primary rounded-lg px-3.5 py-2 text-xs sm:text-sm whitespace-nowrap"
            onClick={addScaleRow}
          >
            + সারি যোগ করুন
          </button>
        </div>
        <div
          tabIndex={0}
          role="region"
          aria-label="গ্রেড স্কেল কনফিগারেশন টেবিল"
          className="overflow-x-auto rounded-xl border border-bd-green-100 dark:border-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700"
        >
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">গ্রেড স্কেল ও শতাংশ হার</caption>
            <thead>
              <tr className="text-xs sm:text-sm text-bd-green-800 dark:text-emerald-300 bg-bd-green-50/50 dark:bg-slate-800/80">
                <th className="py-2.5 px-2 sm:px-3 font-semibold">ন্যূনতম %</th>
                <th className="py-2.5 px-2 sm:px-3 font-semibold">GPA</th>
                <th className="py-2.5 px-2 sm:px-3 font-semibold">গ্রেড</th>
                <th className="py-2.5 px-2 sm:px-3 text-right font-semibold">
                  অ্যাকশন
                </th>
              </tr>
            </thead>
            <tbody>
              {scaleSorted.map((r) => (
                <tr
                  key={r._uid}
                  className="border-t border-bd-green-100 dark:border-slate-800"
                >
                  <td className="py-2 px-2 sm:px-3">
                    <input
                      type="number"
                      className="w-full max-w-[76px] sm:max-w-[96px] rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none tabular-nums"
                      value={r.minPercent}
                      onChange={(e) =>
                        updateScaleRow(r._uid, {
                          minPercent: Number(e.target.value),
                        })
                      }
                      aria-label={`ন্যূনতম % (${r.grade || "গ্রেড"})`}
                    />
                  </td>
                  <td className="py-2 px-2 sm:px-3">
                    <input
                      type="number"
                      step="0.01"
                      className="w-full max-w-[68px] sm:max-w-[84px] rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none tabular-nums"
                      value={r.gpa}
                      onChange={(e) =>
                        updateScaleRow(r._uid, { gpa: Number(e.target.value) })
                      }
                      aria-label={`GPA (${r.grade || "গ্রেড"})`}
                    />
                  </td>
                  <td className="py-2 px-2 sm:px-3">
                    <input
                      className="w-full max-w-[68px] sm:max-w-[84px] rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
                      value={r.grade}
                      onChange={(e) =>
                        updateScaleRow(r._uid, { grade: e.target.value })
                      }
                      aria-label={`গ্রেড (ন্যূনতম ${r.minPercent}%)`}
                    />
                  </td>
                  <td className="py-2 px-2 sm:px-3 text-right">
                    <button
                      type="button"
                      className="text-bd-red-600 dark:text-rose-400 text-xs sm:text-sm font-semibold hover:text-bd-red-800 dark:hover:text-rose-300 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
                      onClick={() => removeScaleRow(r._uid)}
                      aria-label={`সারি মুছুন (${r.grade || "গ্রেড"})`}
                    >
                      মুছুন
                    </button>
                  </td>
                </tr>
              ))}
              {scaleSorted.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="py-3 px-3 text-slate-600 dark:text-slate-400 font-medium"
                  >
                    কোনো সারি নেই
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {scaleDuplicate && (
          <p className="mt-3 text-sm text-bd-red-700 font-medium">
            ন্যূনতম % এর মান ডুপ্লিকেট হতে পারবে না (রেঞ্জ ওভারল্যাপ)।
          </p>
        )}
        {!scaleValid && !scaleDuplicate && (
          <p className="mt-3 text-sm text-bd-red-700 font-medium">
            {scale.length === 0
              ? "কমপক্ষে একটি গ্রেড সারি থাকতে হবে।"
              : "সব সারিতে বৈধ % (০–১০০), GPA ও গ্রেড থাকতে হবে।"}
          </p>
        )}
        <p className="mt-3 text-xs text-slate-700 dark:text-slate-400 font-medium">
          এই টেবিলটিই গ্রেডের একমাত্র উৎস (single source of truth) — লোকালেই
          সংরক্ষিত।
        </p>
      </section>

      {/* Per-class subjects */}
      <section className="space-y-4">
        <h2 className="text-lg font-heading font-semibold text-bd-green-900 dark:text-emerald-300 leading-snug break-words">
          ক্লাস অনুযায়ী বিষয় ও পূর্ণমান
        </h2>
        {classes.map((cls) => (
          <div key={cls.id} className="glass-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="font-heading font-semibold text-bd-green-900 dark:text-emerald-300">
                ক্লাস {cls.name}
              </h3>
              <button
                type="button"
                className="rounded-lg border border-bd-green-700 dark:border-emerald-500 px-3 py-1.5 text-bd-green-700 dark:text-emerald-300 text-xs sm:text-sm font-semibold disabled:opacity-40 hover:bg-bd-green-50 dark:hover:bg-emerald-950/50 transition-all duration-200 whitespace-nowrap"
                disabled={cls.subjects.length >= 8}
                onClick={() => addSubject(cls.id)}
              >
                + বিষয় (স্লট {cls.subjects.length}/8)
              </button>
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label={`ক্লাস ${cls.name} বিষয় ও পূর্ণমান টেবিল`}
              className="overflow-x-auto rounded-xl border border-bd-green-100 dark:border-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700"
            >
              <table className="w-full text-left border-collapse">
                <caption className="sr-only">
                  ক্লাস {cls.name} এর পাঠ্য বিষয় ও পূর্ণমান তালিকা
                </caption>
                <thead>
                  <tr className="text-xs sm:text-sm text-bd-green-800 dark:text-emerald-300 bg-bd-green-50/50 dark:bg-slate-800/80">
                    <th className="py-2.5 px-2.5 sm:px-3 font-semibold">
                      বিষয়ের নাম
                    </th>
                    <th className="py-2.5 px-2 sm:px-3 font-semibold w-24 sm:w-32">
                      পূর্ণমান (০ = নিষ্ক্রিয়)
                    </th>
                    <th className="py-2.5 px-2 sm:px-3 text-right font-semibold w-16">
                      অ্যাকশন
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {cls.subjects.map((s, sIdx) => (
                    <tr
                      key={`${cls.id}-${s.id || sIdx}`}
                      className="border-t border-bd-green-100 dark:border-slate-800"
                    >
                      <td className="py-2 px-2.5 sm:px-3">
                        <input
                          className="w-full min-w-0 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
                          value={s.name}
                          onChange={(e) =>
                            updateSubject(cls.id, s.id, {
                              name: e.target.value,
                            })
                          }
                          aria-label={`বিষয় (ক্লাস ${cls.name})`}
                        />
                      </td>
                      <td className="py-2 px-2 sm:px-3">
                        <input
                          type="number"
                          className="w-20 sm:w-28 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none tabular-nums"
                          value={s.fullMarks}
                          onChange={(e) =>
                            updateSubject(cls.id, s.id, {
                              fullMarks: Number(e.target.value),
                            })
                          }
                          aria-label={`পূর্ণমান (ক্লাস ${cls.name})`}
                        />
                      </td>
                      <td className="py-2 px-2 sm:px-3 text-right">
                        <button
                          type="button"
                          className="text-bd-red-600 dark:text-rose-400 text-xs sm:text-sm font-semibold hover:text-bd-red-800 dark:hover:text-rose-300 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
                          onClick={() => removeSubject(cls.id, s.id)}
                          aria-label={`বিষয় মুছুন (${s.name || "নতুন বিষয়"})`}
                        >
                          মুছুন
                        </button>
                      </td>
                    </tr>
                  ))}
                  {cls.subjects.length === 0 && (
                    <tr>
                      <td
                        colSpan={3}
                        className="py-3 px-3 text-slate-600 dark:text-slate-400 font-medium"
                      >
                        কোনো সক্রিয় বিষয় নেই
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      {/* Other Options — aligning with school goal */}
      <section className="glass-card p-6">
        <h2 className="text-lg font-heading font-semibold mb-3 text-bd-green-900 dark:text-emerald-400">
          অন্যান্য অপশন — স্কুল ম্যানেজমেন্ট
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl border border-bd-green-100 dark:border-slate-800 p-4 bg-white dark:bg-slate-900">
            <div className="font-semibold text-bd-green-800 dark:text-emerald-400">
              গ্রুপ (৯-১২)
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-400 font-medium mt-1">
              Science / Arts / Commerce — Add Student ফর্মে দেখা যাবে
            </div>
            <input
              className="glass-input mt-2"
              value={(school?.groups ?? []).join(", ")}
              onChange={(e) =>
                onSchool({
                  groups: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Science, Arts, Commerce"
              aria-label="গ্রুপ অপশনসমূহ (৯-১২)"
            />
          </div>
          <div className="rounded-xl border border-bd-green-100 dark:border-slate-800 p-4 bg-white dark:bg-slate-900">
            <div className="font-semibold text-bd-green-800 dark:text-emerald-400">
              থিম
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-400 font-medium mt-1">
              ডার্ক / লাইট — সিস্টেম অনুযায়ী
            </div>
            <div className="mt-2">
              <DarkModeToggle />
            </div>
          </div>
          <div className="rounded-xl border border-bd-green-100 dark:border-slate-800 p-4 bg-white dark:bg-slate-900">
            <div className="font-semibold text-bd-green-800 dark:text-emerald-400">
              স্কুল লোগো (ছবি আপলোড)
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-400 font-medium mt-1">
              প্রিন্ট কার্ডে লোগো দেখাতে PNG/JPG/WebP ছবি আপলোড করুন (সর্বোচ্চ ~১০০ KB
              ডাটা URI)
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              {validateLogoDataUrl(school?.logoUrl) && (
                <img
                  src={validateLogoDataUrl(school?.logoUrl)}
                  alt="স্কুল লোগো প্রিভিউ"
                  className="h-12 w-12 object-contain rounded-lg border border-gray-200 dark:border-slate-700 bg-white p-1"
                />
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                aria-label="স্কুল লোগো আপলোড"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setLogoError(null);
                  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
                    setLogoError(
                      "শুধুমাত্র PNG, JPG, WebP বা GIF ছবি আপলোড করা যাবে।",
                    );
                    return;
                  }
                  if (file.size > MAX_LOGO_DATA_URL_LENGTH) {
                    setLogoError(
                      "ছবির আকার অনেক বড় — অনুগ্রহ করে ১০০ KB-এর নিচে ছবি দিন।",
                    );
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    const validated = validateLogoDataUrl(reader.result);
                    if (!validated) {
                      setLogoError(
                        "ছবিটি নিরাপদ ফরম্যাটে নেই বা নির্ধারিত আকারের বেশি।",
                      );
                      return;
                    }
                    onSchool({ logoUrl: validated });
                  };
                  reader.onerror = () => {
                    setLogoError("ছবি পড়তে সমস্যা হয়েছে।");
                  };
                  reader.readAsDataURL(file);
                }}
                className="text-xs text-slate-700 dark:text-slate-300 file:mr-2.5 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-bd-green-800 file:text-white file:text-xs file:font-semibold hover:file:bg-bd-green-900 cursor-pointer"
              />
              {validateLogoDataUrl(school?.logoUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoError(null);
                    onSchool({ logoUrl: "" });
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  লোগো সরান
                </button>
              )}
            </div>
            {logoError && (
              <p
                role="alert"
                className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300"
              >
                {logoError}
              </p>
            )}
          </div>
        </div>
        <SchoolSealSignatureCard
          headTeacherSignatureUrl={school?.headTeacherSignatureUrl}
          schoolSealUrl={school?.schoolSealUrl}
          onUpdate={(patch) => onSchool(patch)}
        />
        <div className="mt-3 text-xs text-slate-700 dark:text-slate-400 font-medium">
          লোগো, সীল ও স্বাক্ষর — ফলাফল কার্ড, আইডি কার্ড, প্রত্যয়ন পত্র ও ছাড়পত্রে
          স্বয়ংক্রিয়ভাবে যুক্ত হবে।
        </div>
      </section>

      <ChangePasswordCard />

      {/* Device Security & Practical Guidance — Transparent Threat Model */}
      <section className="glass-card p-6 border border-emerald-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 shadow-soft">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 flex items-center justify-center text-emerald-800 dark:text-emerald-400">
            <ShieldCheckIcon size={18} />
          </div>
          <div>
            <h2 className="text-lg font-heading font-bold text-gray-950 dark:text-slate-100">
              ডিভাইস নিরাপত্তা চেকলিস্ট ও বাস্তবতা
            </h2>
            <p className="text-xs text-slate-700 dark:text-slate-400 font-medium">
              অফলাইন PWA ও লোকাল ডেটা সুরক্ষার বাস্তবায়ন নির্দেশনা
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/60 p-4 mb-5 text-xs text-amber-950 dark:text-amber-200 leading-relaxed font-medium">
          <p className="font-bold text-sm mb-1 text-amber-900 dark:text-amber-300">
            ⚠️ নিরাপত্তা স্থাপত্য ও লোকাল স্টোরেজ বাস্তবতা:
          </p>
          এই অ্যাপ্লিকেশনটি <b>১০০% অফলাইন-ফার্স্ট</b> এবং সব ডেটা সরাসরি আপনার
          ডিভাইসের ব্রাউজারে (IndexedDB) সংরক্ষিত থাকে। কোনো কেন্দ্রীয় ক্লাউড সার্ভার
          নেই। এই অ্যাপের ভেতরের পাসওয়ার্ড/লগইন কেবল সাধারণ অন-স্ক্রিন লক হিসেবে কাজ
          করে। একই কম্পিউটার বা ডিভাইসে অন্য কোনো ব্যক্তি ব্রাউজার ডেভেলপার টুলস (F12)
          ব্যবহার করলে স্থানীয় ডেটা পড়তে বা কপি করতে পারেন। তাই{" "}
          <b>কম্পিউটার বা ডিভাইসের অপারেটিং সিস্টেম লেভেলের সুরক্ষাই</b> এই অ্যাপের
          মূল নিরাপত্তা সীমানা।
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-bold text-gray-900 dark:text-slate-100">
            প্রাতিষ্ঠানিক নিরাপত্তা চেকলিস্ট (৫টি অপরিহার্য ধাপ):
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-800/40">
              <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 font-bold flex items-center justify-center shrink-0 text-overline">
                ১
              </span>
              <div>
                <b className="text-gray-900 dark:text-slate-200 block">
                  পৃথক কম্পিউটার/ওএস প্রোফাইল
                </b>
                <span className="text-slate-700 dark:text-slate-400">
                  স্কুলের কাজের জন্য অপারেটিং সিস্টেমে পৃথক শিক্ষক ইউজার অ্যাকাউন্ট
                  ব্যবহার করুন।
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-800/40">
              <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 font-bold flex items-center justify-center shrink-0 text-overline">
                ২
              </span>
              <div>
                <b className="text-gray-900 dark:text-slate-200 block">
                  স্বয়ংক্রিয় স্ক্রিন লক
                </b>
                <span className="text-slate-700 dark:text-slate-400">
                  কম্পিউটার বা ফোন ছেড়ে যাওয়ার সময় ২-৫ মিনিটের স্বয়ংক্রিয় স্ক্রিন লক
                  ও পিন চালু রাখুন।
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-800/40">
              <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 font-bold flex items-center justify-center shrink-0 text-overline">
                ৩
              </span>
              <div>
                <b className="text-gray-900 dark:text-slate-200 block">
                  ফুল ডিস্ক এনক্রিপশন
                </b>
                <span className="text-slate-700 dark:text-slate-400">
                  ল্যাপটপ বা কম্পিউটারে Windows BitLocker, Linux LUKS বা Mac
                  FileVault সক্রিয় রাখুন।
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-800/40">
              <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 font-bold flex items-center justify-center shrink-0 text-overline">
                ৪
              </span>
              <div>
                <b className="text-gray-900 dark:text-slate-200 block">
                  ব্রাউজার ও ওএস আপডেট
                </b>
                <span className="text-slate-700 dark:text-slate-400">
                  ব্রাউজার নিয়মিত আপডেট করুন যাতে ব্রাউজার স্যান্ডবক্স ও নিরাপত্তা প্যাচ
                  কার্যকর থাকে।
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-800/40 md:col-span-2">
              <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 font-bold flex items-center justify-center shrink-0 text-overline">
                ৫
              </span>
              <div>
                <b className="text-gray-900 dark:text-slate-200 block">
                  পাসওয়ার্ড-সুরক্ষিত এনক্রিপ্টেড ব্যাকআপ
                </b>
                <span className="text-slate-700 dark:text-slate-400">
                  প্রতি পরীক্ষার পর 'ইমপোর্ট ও ব্যাকআপ' থেকে শক্তিশালী পাসওয়ার্ড দিয়ে
                  AES-256 এনক্রিপ্ট করা ফাইল ডাউনলোড করে নিরাপদ পেনড্রাইভে সংরক্ষণ
                  করুন।
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Storage health & record counts */}
      <section className="glass-card p-6 border border-emerald-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 shadow-soft">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 flex items-center justify-center text-emerald-800 dark:text-emerald-400">
            <ShieldCheckIcon size={18} />
          </div>
          <h2 className="text-lg font-heading font-bold text-gray-950 dark:text-slate-100">
            স্টোরেজ স্বাস্থ্য ও রেকর্ড হিসাব
          </h2>
        </div>
        {storage === null ? (
          <p className="text-sm text-slate-700 dark:text-slate-400 font-medium">
            স্টোরেজ তথ্য উপলব্ধ নয়।
          </p>
        ) : (
          <div className="text-sm space-y-2 mt-3 text-slate-700 dark:text-slate-300">
            <div>
              স্থায়ী স্টোরেজ:{" "}
              {storage.persisted ? (
                <span className="text-bd-green-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                  অনুমোদিত (Granted) <CheckIcon size={12} />
                </span>
              ) : (
                <span className="text-amber-950 dark:text-amber-300 font-bold">
                  সাধারণ (Best-effort — চাপে ডেটা মুছে যেতে পারে)
                </span>
              )}
            </div>
            {storageWarning && (
              <p className="text-xs text-amber-950 dark:text-amber-300 font-semibold">
                {storageWarning}
              </p>
            )}
            {storage.quota > 0 && (
              <div className="text-slate-700 dark:text-slate-300 font-medium">
                ব্যবহার: {(storage.usage / 1048576).toFixed(2)} MB / মোট{" "}
                {(storage.quota / 1048576).toFixed(0)} MB
              </div>
            )}
            <div className="text-slate-700 dark:text-slate-300 font-medium">
              রেকর্ড: শিক্ষার্থী {studentCount} • ফ্লন ফেজ {flnPhaseCount} • মটর{" "}
              {mtrRecordCount} • স্ন্যাপশট {snapshotCount}
            </div>
          </div>
        )}
      </section>

      {/* Browser Cache Refresh — safe, preserves all user data */}
      <section className="glass-card p-6 border border-sky-200 dark:border-sky-800/50 bg-sky-50/30 dark:bg-sky-950/20">
        <h2 className="text-lg font-heading font-semibold mb-2 text-sky-900 dark:text-sky-200">
          ব্রাউজার ক্যাশ পরিষ্কার ও অ্যাপ রিফ্রেশ
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 font-medium mb-4 leading-relaxed">
          নতুন আপডেট না দেখা গেলে বা পুরনো ক্যাশ আটকে থাকলে এই বাটন চাপুন।{" "}
          <b>IndexedDB-এর কোনো শিক্ষার্থী বা নম্বর মুছবে না</b> — শুধু পুরনো ব্রাউজার
          ক্যাশ ও সার্ভিস ওয়ার্কার পরিষ্কার করে নতুন সংস্করণ লোড হবে।
        </p>
        <button
          type="button"
          onClick={() =>
            void (async () => {
              await clearBrowserCachePreservingData();
              window.location.reload();
            })()
          }
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white px-5 py-2.5 text-sm font-bold transition-colors shadow-sm"
        >
          <span>ব্রাউজার ক্যাশ পরিষ্কার ও রিফ্রেশ করুন</span>
        </button>
      </section>

      {/* Factory Reset — local lite DB */}
      <section className="glass-card p-4 sm:p-6 border-2 border-bd-red-200 dark:border-rose-900/40 bg-bd-red-50/30 dark:bg-rose-950/20">
        <h2 className="text-lg font-heading font-semibold mb-2 text-bd-red-700 dark:text-rose-400">
          ডেঞ্জার জোন — সব ডেটা রিসেট
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 font-medium mb-4">
          এই বাটন চাপলে <b>IndexedDB + LocalStorage</b> এর সব ডেটা (স্কুল,
          শিক্ষার্থী, ইউজার, সেশন) মুছে যাবে এবং ব্রাউজার রিফ্রেশ হয়ে আবার{" "}
          <b>নতুন করে সাইন আপ</b> করতে হবে। Vercel এ deploy এর পর নতুন ইউজাররা
          এখান থেকেই শুরু করবে — কোনো ইমেইল ভেরিফিকেশন লাগে না।
        </p>
        <div className="flex flex-wrap flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => void downloadBackup()}
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-lg border-2 border-bd-green-600 dark:border-emerald-500 text-bd-green-700 dark:text-emerald-300 px-5 py-2.5 text-sm font-bold hover:bg-bd-green-50 dark:hover:bg-emerald-950/50 transition-colors"
          >
            ⤓ আগে ব্যাকআপ ডাউনলোড করুন (সুপারিশকৃত)
          </button>
          {canResetSchool && (
            <button
              type="button"
              disabled={resetAction.inFlight}
              onClick={() => setResetDialogOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-bd-red-600 text-white px-5 py-2.5 text-sm font-bold hover:bg-bd-red-700 transition-colors shadow-sm disabled:opacity-50"
            >
              <TrashIcon size={16} />
              <span>সব ডেটা মুছে ফেলুন (Factory Reset)</span>
            </button>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-700 font-medium">
          টিপস: নতুন ইউজার ইমেইল + পাসওয়ার্ড (৬ অক্ষর) দিয়ে সাইন আপ করবে → তাৎক্ষণিক
          লগইন → কোনো ইমেইল ভেরিফিকেশন নেই।
        </p>
      </section>

      {/* Saved indicator */}
      {showSaved && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-30 rounded-full bg-bd-green-700 px-5 py-2.5 text-white text-sm font-medium shadow-soft-lg inline-flex items-center gap-1.5"
        >
          <CheckIcon size={14} />
          <span>সংরক্ষিত</span>
          {resetError && (
            <div
              role="alert"
              className="rounded-xl border border-danger bg-surface p-3 text-xs font-medium text-danger"
            >
              {resetError}
            </div>
          )}
          <ConfirmDialog
            isOpen={resetDialogOpen}
            title="সব ডেটা মুছে ফেলুন (Factory Reset)"
            message="সব লোকাল ডেটা, শিক্ষার্থী, নম্বর এবং ব্যাকআপ স্ন্যাপশট স্থায়ীভাবে মুছে যাবে! নিশ্চিত?"
            detail="চালিয়ে যাওয়ার আগে উপরে থেকে একটি ব্যাকআপ ডাউনলোড করে রাখা সুপারিশকৃত।"
            confirmLabel="সব ডেটা মুছে ফেলুন"
            requiredInput="RESET"
            requiredInputLabel="নিশ্চিত করতে বড় হাতের অক্ষরে লিখুন: RESET"
            isBusy={resetAction.inFlight}
            onCancel={() => setResetDialogOpen(false)}
            onConfirm={() => void resetAction.run()}
          />
        </div>
      )}
      {resetError && (
        <div
          role="alert"
          className="rounded-xl border border-danger bg-surface p-3 text-xs font-medium text-danger"
        >
          {resetError}
        </div>
      )}
      <ConfirmDialog
        isOpen={resetDialogOpen}
        title="সব ডেটা মুছে ফেলুন (Factory Reset)"
        message="সব লোকাল ডেটা, শিক্ষার্থী, নম্বর এবং ব্যাকআপ স্ন্যাপশট স্থায়ীভাবে মুছে যাবে! নিশ্চিত?"
        detail="চালিয়ে যাওয়ার আগে উপরে থেকে একটি ব্যাকআপ ডাউনলোড করে রাখা সুপারিশকৃত।"
        confirmLabel="সব ডেটা মুছে ফেলুন"
        requiredInput="RESET"
        requiredInputLabel="নিশ্চিত করতে বড় হাতের অক্ষরে লিখুন: RESET"
        isBusy={resetAction.inFlight}
        onCancel={() => setResetDialogOpen(false)}
        onConfirm={() => void resetAction.run()}
      />
    </div>
  );
}
