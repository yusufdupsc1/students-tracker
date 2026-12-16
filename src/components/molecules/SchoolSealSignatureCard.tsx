import { useRef, useState } from "react";
import { validateLogoDataUrl } from "../../lib/sanitization";
import { compressSchoolAsset } from "../../lib/studentPhoto";

export interface SchoolSealSignatureCardProps {
  readonly headTeacherSignatureUrl?: string | undefined;
  readonly schoolSealUrl?: string | undefined;
  readonly onUpdate: (patch: {
    headTeacherSignatureUrl?: string;
    schoolSealUrl?: string;
  }) => void;
}

function AssetSlot({
  title,
  hint,
  kind,
  currentUrl,
  onSave,
  onDelete,
}: {
  readonly title: string;
  readonly hint: string;
  readonly kind: "seal" | "signature";
  readonly currentUrl: string | undefined;
  readonly onSave: (url: string) => void;
  readonly onDelete: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const safeUrl = validateLogoDataUrl(currentUrl);

  async function handleSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const dataUrl = await compressSchoolAsset(file, kind);
      onSave(dataUrl);
    } catch (error) {
      setErr(
        error instanceof Error ? error.message : "ছবি সংরক্ষণে সমস্যা হয়েছে।",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-bd-green-100 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 space-y-3">
      <div>
        <div className="font-semibold text-bd-green-800 dark:text-emerald-400">
          {title}
        </div>
        <p className="text-xs text-slate-700 dark:text-slate-400 font-medium mt-0.5">
          {hint}
        </p>
      </div>

      {/* Live White-Paper Preview */}
      <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white p-3 min-h-[84px] flex items-center justify-center">
        {safeUrl ? (
          <img
            src={safeUrl}
            alt={title}
            className={
              kind === "signature"
                ? "max-h-14 max-w-full object-contain"
                : "h-16 w-16 object-contain"
            }
          />
        ) : (
          <span className="text-xs text-slate-600 dark:text-slate-600 font-medium">
            এখনও সংরক্ষিত নেই
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={`${title} আপলোড`}
          onChange={(e) => {
            void handleSelect(e);
          }}
          className="hidden"
        />
        <input
          ref={camRef}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label={`${title} ক্যামেরা`}
          onChange={(e) => {
            void handleSelect(e);
          }}
          className="hidden"
        />

        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="px-3 py-1.5 min-h-[38px] rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
        >
          {busy ? "প্রসেস হচ্ছে…" : safeUrl ? "পরিবর্তন করুন" : "ইমপোর্ট / আপলোড"}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => camRef.current?.click()}
          className="px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap disabled:opacity-50"
        >
          ক্যামেরা
        </button>

        {safeUrl && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setErr(null);
              onDelete();
            }}
            className="px-2.5 py-1.5 min-h-[38px] rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap"
          >
            মুছুন
          </button>
        )}
      </div>

      {err && (
        <p
          role="alert"
          className="text-xs font-semibold text-rose-700 dark:text-rose-300"
        >
          {err}
        </p>
      )}
    </div>
  );
}

/**
 * Settings card for importing, editing, and deleting Head Teacher Signature & Official School Seal.
 */
export function SchoolSealSignatureCard({
  headTeacherSignatureUrl,
  schoolSealUrl,
  onUpdate,
}: SchoolSealSignatureCardProps) {
  return (
    <div className="mt-4 grid sm:grid-cols-2 gap-4">
      <AssetSlot
        title="প্রধান শিক্ষকের স্বাক্ষর (Signature)"
        hint="স্বচ্ছ PNG বা সাদা কাগজে স্বাক্ষরের ছবি আপলোড করুন — আইডি কার্ড, প্রত্যয়ন পত্র, ছাড়পত্র ও ফলাফল কার্ডে অটো বসবে।"
        kind="signature"
        currentUrl={headTeacherSignatureUrl}
        onSave={(url) => onUpdate({ headTeacherSignatureUrl: url })}
        onDelete={() => onUpdate({ headTeacherSignatureUrl: "" })}
      />
      <AssetSlot
        title="বিদ্যালয়ের অফিসিয়াল সীল (Official Seal)"
        hint="বিদ্যালয় বা প্রধান শিক্ষকের সীলের PNG/JPG ছবি আপলোড করুন — প্রত্যয়ন পত্র, ছাড়পত্র ও ফলাফল কার্ডে অটো বসবে।"
        kind="seal"
        currentUrl={schoolSealUrl}
        onSave={(url) => onUpdate({ schoolSealUrl: url })}
        onDelete={() => onUpdate({ schoolSealUrl: "" })}
      />
    </div>
  );
}
