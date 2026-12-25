import { parseLocalizedNumber } from "../../lib/numerals";
import type { FormState } from "../../lib/studentForm";

export interface StudentAcademicSectionProps {
  readonly form: FormState;
  readonly setForm: (f: FormState) => void;
  readonly classOptions: readonly number[];
  readonly classNames?: Record<number, string> | undefined;
  readonly fieldErrors?: Record<string, string> | undefined;
}

const SELECT_CLS =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2.5 text-body-sm text-text-primary focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none transition-all shadow-xs min-h-[44px]";
const INPUT_CLS =
  "mt-1 w-full rounded-md border border-border bg-surface px-3.5 py-2.5 text-body-sm text-text-primary placeholder:text-text-tertiary focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none transition-all shadow-xs min-h-[44px]";
const LABEL_CLS = "text-caption font-bold text-text-secondary";

/**
 * Institutional metadata section (class, roll, section) inside StudentFormModal.
 */
export function StudentAcademicSection({
  form,
  setForm,
  classOptions,
  classNames,
  fieldErrors,
}: StudentAcademicSectionProps) {
  const rawRoll = form.roll.trim();
  const parsedRoll = rawRoll === "" ? null : parseLocalizedNumber(rawRoll);
  const rollErr =
    rawRoll !== "" &&
    (parsedRoll === null || !Number.isInteger(parsedRoll) || parsedRoll < 1)
      ? "সঠিক রোল দিন (১ বা তার বেশি)"
      : fieldErrors?.roll;

  return (
    <div className="bg-surface-raised border border-border rounded-xl p-3.5 space-y-3">
      <div className="text-xs font-bold text-accent flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-bd-green-600" />
        <span>১. প্রাতিষ্ঠানিক তথ্য</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <label className="block">
          <span className={LABEL_CLS}>শ্রেণি *</span>
          <select
            value={String(form.classId)}
            onChange={(e) =>
              setForm({ ...form, classId: Number(e.target.value) })
            }
            className={SELECT_CLS}
          >
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {classNames?.[c] ?? `ক্লাস ${c}`} ({c})
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className={LABEL_CLS}>রোল নম্বর *</span>
          <input
            type="text"
            inputMode="numeric"
            value={form.roll}
            onChange={(e) => setForm({ ...form, roll: e.target.value })}
            aria-invalid={Boolean(rollErr)}
            className={INPUT_CLS}
            placeholder="যেমন: ১"
          />
          {rollErr && (
            <p role="alert" className="text-xs text-danger mt-1">
              {rollErr}
            </p>
          )}
        </label>

        <label className="block col-span-2 sm:col-span-1">
          <span className={LABEL_CLS}>শাখা (Section)</span>
          <select
            value={form.section}
            onChange={(e) => setForm({ ...form, section: e.target.value })}
            className={SELECT_CLS}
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

      <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={form.specialNeeds}
          onChange={(e) => setForm({ ...form, specialNeeds: e.target.checked })}
          className="h-4 w-4 rounded border-border text-accent focus:ring-accent"
        />
        <span className="text-xs font-semibold text-text-primary">
          বিশেষ চাহিদাসম্পন্ন শিক্ষার্থী{" "}
          <span className="text-text-secondary font-normal">
            (এনসিটিবি ২০২৬ অনুযায়ী ৩৩% পাস নম্বর প্রযোজ্য)
          </span>
        </span>
      </label>
    </div>
  );
}
