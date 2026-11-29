import { useEffect, useRef } from "react";
import type { Student, TermKey } from "../types";
import { getStudentTermMarks } from "../lib/calculations";
import { parseLocalizedNumber } from "../lib/numerals";
import { CloseIcon, CheckIcon, UserPlusIcon } from "./Icons";

export type FormState = {
  id: string | null;
  version?: number;
  classId: number;
  roll: string;
  name: string;
  guardian: string;
  village: string;
  attendance: string;
  section: string;
  group: string;
  gender: string;
  dob: string;
  phone: string;
  bloodGroup: string;
  religion: string;
  address: string;
  marks: Record<string, string>;
};

export function emptyForm(
  classId: number,
  active: { name: string }[],
): FormState {
  const marks: Record<string, string> = {};
  for (const s of active) marks[s.name] = "";
  return {
    id: null,
    classId,
    roll: "",
    name: "",
    guardian: "",
    village: "",
    attendance: "",
    section: "",
    group: "",
    gender: "",
    dob: "",
    phone: "",
    bloodGroup: "",
    religion: "",
    address: "",
    marks,
  };
}

export function studentToForm(
  s: Student,
  active: { name: string }[],
  term?: TermKey,
): FormState {
  const termMarks = getStudentTermMarks(s, term);
  const marks: Record<string, string> = {};
  for (const sub of active) {
    const m = termMarks[sub.name];
    marks[sub.name] = m == null ? "" : String(m);
  }
  return {
    id: s.id,
    version: s.version,
    classId: s.classId,
    roll: String(s.roll),
    name: s.name,
    guardian: s.guardian ?? "",
    village: s.village ?? "",
    attendance: s.attendance != null ? String(s.attendance) : "",
    section: s.section ?? "",
    group: s.group ?? "",
    gender: s.gender ?? "",
    dob: s.dob ?? "",
    phone: s.phone ?? "",
    bloodGroup: s.bloodGroup ?? "",
    religion: s.religion ?? "",
    address: s.address ?? "",
    marks,
  };
}

const inputClass =
  "mt-1 w-full rounded-md border border-border bg-surface px-3.5 py-2.5 text-body-sm text-text-primary placeholder:text-text-tertiary focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none transition-all shadow-xs min-h-[44px]";

const selectClass =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2.5 text-body-sm text-text-primary focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none transition-all shadow-xs min-h-[44px]";

const labelClass = "text-caption font-bold text-text-secondary";

export function StudentFormModal({
  form,
  setForm,
  active,
  onClose,
  onSave,
  saving = false,
  error,
  fieldErrors,
  classNames,
}: {
  form: FormState;
  setForm: (f: FormState) => void;
  active: { name: string; fullMarks: number }[];
  onClose: () => void;
  onSave: () => void | Promise<unknown>;
  saving?: boolean;
  error: string;
  fieldErrors?: Record<string, string>;
  classNames?: Record<number, string>;
}) {
  const setMark = (name: string, value: string) =>
    setForm({ ...form, marks: { ...form.marks, [name]: value } });

  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;

    // Focus first interactive element in modal once on mount
    const focusable = modalRef.current?.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusable && focusable.length > 0) {
      focusable[0].focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab" && modalRef.current) {
        const elements = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter(
          (el) => !el.hasAttribute("disabled") && el.offsetParent !== null,
        );

        if (elements.length === 0) return;

        const first = elements[0];
        const last = elements[elements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            last.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === last) {
            first.focus();
            e.preventDefault();
          }
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus();
    };
  }, []);

  // Build dynamic class options from classNames prop
  const classOptions = classNames
    ? Object.keys(classNames)
        .map(Number)
        .filter((n) => n > 0 && Number.isInteger(n))
        .sort((a, b) => a - b)
    : [1, 2, 3, 4, 5];

  const classNameText = classNames?.[form.classId] ?? `শ্রেণি ${form.classId}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-950/60 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
    >
      <div
        ref={modalRef}
        className="bg-surface w-full max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-xl border border-border flex flex-col max-h-[92dvh] overflow-hidden"
      >
        {/* Mobile Drag Handle */}
        <div className="w-10 h-1 rounded-full mx-auto mt-2.5 mb-1 bg-border sm:hidden" />

        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-surface-raised">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-accent-subtle text-accent flex items-center justify-center shrink-0 border border-accent/20">
              <UserPlusIcon size={16} />
            </div>
            <div>
              <h2
                id="student-modal-title"
                className="text-base sm:text-lg font-heading font-bold text-text-primary leading-snug"
              >
                {form.id ? "শিক্ষার্থী তথ্য সম্পাদনা" : "নতুন শিক্ষার্থী নিবন্ধন"}
              </h2>
              <p className="text-caption text-text-secondary font-medium">
                {classNameText} {form.roll ? `• রোল: ${form.roll}` : ""}{" "}
                {form.name ? `(${form.name})` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="বন্ধ করুন"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-4 max-h-[calc(92vh-130px)]">
          {error && (
            <div className="rounded-xl bg-bd-red-50 dark:bg-rose-950/50 border border-bd-red-200 dark:border-rose-800 text-bd-red-700 dark:text-rose-200 text-xs font-semibold p-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-bd-red-500 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Academic Information */}
          <div className="bg-gray-50/70 dark:bg-slate-800/50 border border-gray-200/80 dark:border-slate-700/80 rounded-xl p-3.5 space-y-3">
            <div className="text-xs font-bold text-bd-green-900 dark:text-emerald-300 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-bd-green-600" />
              <span>১. প্রাতিষ্ঠানিক তথ্য</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className={labelClass}>শ্রেণি *</span>
                <select
                  value={String(form.classId)}
                  onChange={(e) =>
                    setForm({ ...form, classId: Number(e.target.value) })
                  }
                  className={selectClass}
                >
                  {classOptions.map((c) => (
                    <option key={c} value={c}>
                      {classNames?.[c] ?? `ক্লাস ${c}`} ({c})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className={labelClass}>রোল নম্বর *</span>
                {(() => {
                  const rawRoll = form.roll.trim();
                  const parsedRoll =
                    rawRoll === "" ? null : parseLocalizedNumber(rawRoll);
                  const rollErr =
                    rawRoll !== "" &&
                    (parsedRoll === null ||
                      !Number.isInteger(parsedRoll) ||
                      parsedRoll < 1)
                      ? "সঠিক রোল দিন (১ বা তার বেশি)"
                      : fieldErrors?.roll;
                  return (
                    <>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.roll}
                        onChange={(e) =>
                          setForm({ ...form, roll: e.target.value })
                        }
                        aria-invalid={Boolean(rollErr)}
                        className={inputClass}
                        placeholder="যেমন: ১"
                      />
                      {rollErr && (
                        <p
                          role="alert"
                          className="text-xs text-bd-red-600 dark:text-rose-400 mt-1"
                        >
                          {rollErr}
                        </p>
                      )}
                    </>
                  );
                })()}
              </label>

              <label className="block col-span-2 sm:col-span-1">
                <span className={labelClass}>শাখা (Section)</span>
                <select
                  value={form.section}
                  onChange={(e) =>
                    setForm({ ...form, section: e.target.value })
                  }
                  className={selectClass}
                >
                  <option value="">— প্রযোজ্য নয় —</option>
                  <option value="ক">ক শাখা</option>
                  <option value="খ">খ শাখা</option>
                  <option value="গ">গ শাখা</option>
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                  <option value="C">Section C</option>
                </select>
              </label>
            </div>
          </div>

          {/* Section 2: Personal & Contact Information */}
          <div className="bg-gray-50/70 dark:bg-slate-800/50 border border-gray-200/80 dark:border-slate-700/80 rounded-xl p-3.5 space-y-3">
            <div className="text-xs font-bold text-bd-green-900 dark:text-emerald-300 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-bd-green-600" />
              <span>২. শিক্ষার্থীর ব্যক্তিগত ও যোগাযোগ তথ্য</span>
            </div>

            {/* Name */}
            <label className="block">
              <span className={labelClass}>শিক্ষার্থীর পূর্ণ নাম *</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
                placeholder="যেমন: মোঃ রহিম হাসান"
              />
            </label>

            {/* Gender, DOB, Blood Group */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className={labelClass}>লিঙ্গ</span>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className={selectClass}
                >
                  <option value="">— নির্বাচন করুন —</option>
                  <option value="male">ছেলে (Male)</option>
                  <option value="female">মেয়ে (Female)</option>
                  <option value="other">অন্যান্য</option>
                </select>
              </label>

              <label className="block">
                <span className={labelClass}>জন্ম তারিখ</span>
                <input
                  type="date"
                  value={form.dob}
                  onChange={(e) => setForm({ ...form, dob: e.target.value })}
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className={labelClass}>রক্তের গ্রুপ</span>
                <select
                  value={form.bloodGroup}
                  onChange={(e) =>
                    setForm({ ...form, bloodGroup: e.target.value })
                  }
                  className={selectClass}
                >
                  <option value="">— নির্বাচন করুন —</option>
                  <option value="A+">A+</option>
                  <option value="A-">A-</option>
                  <option value="B+">B+</option>
                  <option value="B-">B-</option>
                  <option value="O+">O+</option>
                  <option value="O-">O-</option>
                  <option value="AB+">AB+</option>
                  <option value="AB-">AB-</option>
                </select>
              </label>
            </div>

            {/* Guardian & Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className={labelClass}>অভিভাবকের নাম</span>
                <input
                  value={form.guardian}
                  onChange={(e) =>
                    setForm({ ...form, guardian: e.target.value })
                  }
                  className={inputClass}
                  placeholder="পিতা / মাতার নাম"
                />
              </label>

              <label className="block">
                <span className={labelClass}>মোবাইল নম্বর (SMS/WhatsApp)</span>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={inputClass}
                  placeholder="017XXXXXXXX"
                />
              </label>
            </div>

            {/* Village, Religion, Attendance */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className={labelClass}>গ্রাম / এলাকা</span>
                <input
                  value={form.village}
                  onChange={(e) =>
                    setForm({ ...form, village: e.target.value })
                  }
                  className={inputClass}
                  placeholder="যেমন: বেজখণ্ড"
                />
              </label>

              <label className="block">
                <span className={labelClass}>ধর্ম</span>
                <select
                  value={form.religion}
                  onChange={(e) =>
                    setForm({ ...form, religion: e.target.value })
                  }
                  className={selectClass}
                >
                  <option value="">— নির্বাচন করুন —</option>
                  <option value="Islam">ইসলাম (Islam)</option>
                  <option value="Hindu">হিন্দু (Hindu)</option>
                  <option value="Christian">খ্রিস্টান (Christian)</option>
                  <option value="Buddhist">বৌদ্ধ (Buddhist)</option>
                  <option value="Other">অন্যান্য</option>
                </select>
              </label>

              <label className="block">
                <span className={labelClass}>উপস্থিতির হার (%)</span>
                {(() => {
                  const rawAtt = form.attendance.trim();
                  const parsedAtt =
                    rawAtt === "" ? null : parseLocalizedNumber(rawAtt);
                  const attErr =
                    rawAtt !== "" &&
                    (parsedAtt === null || parsedAtt < 0 || parsedAtt > 100)
                      ? "উপস্থিতি ০–১০০ এর মধ্যে সঠিক সংখ্যা দিন"
                      : fieldErrors?.attendance;
                  return (
                    <>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={form.attendance}
                        onChange={(e) =>
                          setForm({ ...form, attendance: e.target.value })
                        }
                        aria-invalid={Boolean(attErr)}
                        className={inputClass}
                        placeholder="যেমন: ৯৫"
                      />
                      {attErr && (
                        <p
                          role="alert"
                          className="text-xs text-bd-red-600 dark:text-rose-400 mt-1"
                        >
                          {attErr}
                        </p>
                      )}
                    </>
                  );
                })()}
              </label>
            </div>

            {/* Address & Group (if 9-12) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className={labelClass}>বাড়ি / পূর্ণ ঠিকানা</span>
                <input
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  className={inputClass}
                  placeholder="বাড়ি নং, রাস্তা, ডাকঘর"
                />
              </label>

              <label className="block">
                <span className={labelClass}>বিভাগ / গ্রুপ (৯ম-১২শ শ্রেণি)</span>
                <select
                  value={form.group}
                  onChange={(e) => setForm({ ...form, group: e.target.value })}
                  className={selectClass}
                >
                  <option value="">— প্রযোজ্য নয় —</option>
                  <option value="General">সাধারণ (General)</option>
                  <option value="Science">বিজ্ঞান (Science)</option>
                  <option value="Arts">মানবিক (Humanities)</option>
                  <option value="Commerce">ব্যবসায় শিক্ষা (Commerce)</option>
                </select>
              </label>
            </div>
          </div>

          {/* Section 3: Subject Marks Entry */}
          <div className="bg-gray-50/70 dark:bg-slate-800/50 border border-gray-200/80 dark:border-slate-700/80 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-bd-green-900 dark:text-emerald-300 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-bd-green-600" />
                <span>৩. বিষয়ভিত্তিক নম্বর এন্ট্রি</span>
              </div>
              <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                মোট সক্রিয় বিষয়: {active.length} টি
              </span>
            </div>

            {active.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-400 py-2">
                এই ক্লাসে কোনো সক্রিয় বিষয় নেই — সেটিংস থেকে বিষয় কনফিগার করুন।
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {active.map((s) => {
                  const raw = form.marks[s.name]?.trim() ?? "";
                  const m = raw === "" ? null : parseLocalizedNumber(raw);
                  let fieldErr = fieldErrors?.[s.name];
                  if (!fieldErr && raw !== "") {
                    if (m === null) {
                      fieldErr = "সঠিক সংখ্যা দিন";
                    } else if (m < 0) {
                      fieldErr = "নম্বর ০-এর কম হতে পারবে না";
                    } else if (m > s.fullMarks) {
                      fieldErr = `নম্বর পূর্ণমান ${s.fullMarks}-এর বেশি হতে পারবে না`;
                    }
                  }
                  const pct =
                    m == null || !Number.isFinite(m) || s.fullMarks <= 0
                      ? null
                      : (m / s.fullMarks) * 100;
                  return (
                    <div
                      key={s.name}
                      className="bg-white dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-xl p-2.5 shadow-xs hover:border-bd-green-300 transition-colors"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor={`subject-mark-${s.name}`}
                          className="text-xs font-bold text-gray-800 dark:text-gray-200 cursor-pointer"
                        >
                          {s.name}
                        </label>
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-700/60 px-2 py-0.5 rounded">
                          পূর্ণমান: {s.fullMarks}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          id={`subject-mark-${s.name}`}
                          type="text"
                          inputMode="decimal"
                          value={raw}
                          placeholder="প্রাপ্ত নম্বর"
                          aria-label={`${s.name} প্রাপ্ত নম্বর (পূর্ণমান ${s.fullMarks})`}
                          aria-invalid={Boolean(fieldErr)}
                          onChange={(e) => setMark(s.name, e.target.value)}
                          className={`w-full rounded-lg border bg-white dark:bg-gray-700 px-3 py-1.5 text-sm text-gray-900 dark:text-gray-100 focus:ring-2 focus:outline-none transition-all shadow-xs ${
                            fieldErr
                              ? "border-bd-red-500 focus:border-bd-red-600 focus:ring-bd-red-500/20"
                              : "border-gray-300 dark:border-gray-600 focus:border-bd-green-600 focus:ring-bd-green-600/20"
                          }`}
                        />
                        {pct != null && !fieldErr && (
                          <span
                            className={`text-xs font-bold px-2 py-1 rounded-lg shrink-0 ${
                              pct >= 80
                                ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                                : pct >= 40
                                  ? "bg-bd-green-50 dark:bg-emerald-950/40 text-bd-green-800 dark:text-emerald-300 border border-bd-green-200 dark:border-emerald-800"
                                  : "bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                            }`}
                          >
                            {pct.toFixed(0)}%
                          </span>
                        )}
                      </div>
                      {fieldErr && (
                        <p
                          role="alert"
                          className="text-xs text-bd-red-600 dark:text-rose-400 mt-1"
                        >
                          {fieldErr}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3 border-t border-gray-100 dark:border-gray-700 bg-gray-50/90 dark:bg-gray-800/90 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors shadow-xs disabled:opacity-50"
          >
            বাতিল
          </button>
          <button
            type="button"
            onClick={() => void onSave()}
            disabled={saving}
            className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-50"
          >
            <CheckIcon size={16} className="text-white" />
            <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
