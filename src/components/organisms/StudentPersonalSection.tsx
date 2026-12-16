import { parseLocalizedNumber } from "../../lib/numerals";
import type { FormState } from "../../lib/studentForm";

export interface StudentPersonalSectionProps {
  readonly form: FormState;
  readonly setForm: (f: FormState) => void;
  readonly fieldErrors?: Record<string, string> | undefined;
}

const INPUT_CLS =
  "mt-1 w-full rounded-md border border-border bg-surface px-3.5 py-2.5 text-body-sm text-text-primary placeholder:text-text-tertiary focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none transition-all shadow-xs min-h-[44px]";
const SELECT_CLS =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2.5 text-body-sm text-text-primary focus:border-accent focus:ring-2 focus:ring-accent/20 focus:outline-none transition-all shadow-xs min-h-[44px]";
const LABEL_CLS = "text-caption font-bold text-text-secondary";

/**
 * Personal, guardian, and attendance metadata section inside StudentFormModal.
 */
export function StudentPersonalSection({
  form,
  setForm,
  fieldErrors,
}: StudentPersonalSectionProps) {
  const rawAtt = form.attendance.trim();
  const parsedAtt = rawAtt === "" ? null : parseLocalizedNumber(rawAtt);
  const attErr =
    rawAtt !== "" && (parsedAtt === null || parsedAtt < 0 || parsedAtt > 100)
      ? "উপস্থিতি ০–১০০ এর মধ্যে সঠিক সংখ্যা দিন"
      : fieldErrors?.attendance;

  return (
    <div className="bg-surface-raised border border-border rounded-xl p-3.5 space-y-3">
      <div className="text-xs font-bold text-accent flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-bd-green-600" />
        <span>২. শিক্ষার্থীর ব্যক্তিগত ও যোগাযোগ তথ্য</span>
      </div>

      <label className="block">
        <span className={LABEL_CLS}>শিক্ষার্থীর পূর্ণ নাম *</span>
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className={INPUT_CLS}
          placeholder="যেমন: মোঃ রহিম হাসান"
        />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block">
          <span className={LABEL_CLS}>লিঙ্গ</span>
          <select
            value={form.gender}
            onChange={(e) => setForm({ ...form, gender: e.target.value })}
            className={SELECT_CLS}
          >
            <option value="">— নির্বাচন করুন —</option>
            <option value="male">ছেলে (Male)</option>
            <option value="female">মেয়ে (Female)</option>
            <option value="other">অন্যান্য</option>
          </select>
        </label>
        <label className="block">
          <span className={LABEL_CLS}>জন্ম তারিখ</span>
          <input
            type="date"
            value={form.dob}
            onChange={(e) => setForm({ ...form, dob: e.target.value })}
            className={INPUT_CLS}
          />
        </label>
        <label className="block">
          <span className={LABEL_CLS}>রক্তের গ্রুপ</span>
          <select
            value={form.bloodGroup}
            onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
            className={SELECT_CLS}
          >
            <option value="">— নির্বাচন করুন —</option>
            {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className={LABEL_CLS}>অভিভাবকের নাম</span>
          <input
            value={form.guardian}
            onChange={(e) => setForm({ ...form, guardian: e.target.value })}
            className={INPUT_CLS}
            placeholder="পিতা / মাতার নাম"
          />
        </label>
        <label className="block">
          <span className={LABEL_CLS}>মোবাইল নম্বর (SMS/WhatsApp)</span>
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className={INPUT_CLS}
            placeholder="017XXXXXXXX"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block">
          <span className={LABEL_CLS}>গ্রাম / এলাকা</span>
          <input
            value={form.village}
            onChange={(e) => setForm({ ...form, village: e.target.value })}
            className={INPUT_CLS}
            placeholder="যেমন: বেজখণ্ড"
          />
        </label>
        <label className="block">
          <span className={LABEL_CLS}>ধর্ম</span>
          <select
            value={form.religion}
            onChange={(e) => setForm({ ...form, religion: e.target.value })}
            className={SELECT_CLS}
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
          <span className={LABEL_CLS}>উপস্থিতির হার (%)</span>
          <input
            type="text"
            inputMode="decimal"
            value={form.attendance}
            onChange={(e) => setForm({ ...form, attendance: e.target.value })}
            aria-invalid={Boolean(attErr)}
            className={INPUT_CLS}
            placeholder="যেমন: ৯৫"
          />
          {attErr && (
            <p role="alert" className="text-xs text-danger mt-1">
              {attErr}
            </p>
          )}
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className={LABEL_CLS}>বাড়ি / পূর্ণ ঠিকানা</span>
          <input
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className={INPUT_CLS}
            placeholder="বাড়ি নং, রাস্তা, ডাকঘর"
          />
        </label>
        <label className="block">
          <span className={LABEL_CLS}>বিভাগ / গ্রুপ (৯ম-১২শ শ্রেণি)</span>
          <select
            value={form.group}
            onChange={(e) => setForm({ ...form, group: e.target.value })}
            className={SELECT_CLS}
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
  );
}
