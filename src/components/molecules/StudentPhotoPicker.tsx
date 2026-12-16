import { useRef, useState } from "react";
import { compressStudentPhoto } from "../../lib/studentPhoto";
import { StudentAvatar } from "../atoms";

export interface StudentPhotoPickerProps {
  readonly name: string;
  readonly photoUrl: string;
  readonly onChange: (nextPhotoUrl: string) => void;
}

/**
 * Compact student portrait uploader supporting both mobile camera capture and gallery upload.
 */
export function StudentPhotoPicker({
  name,
  photoUrl,
  onChange,
}: StudentPhotoPickerProps) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setPhotoError("");
    try {
      const dataUrl = await compressStudentPhoto(file);
      onChange(dataUrl);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : "ছবি আপলোড করতে সমস্যা হয়েছে।",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-surface-raised border border-border rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center gap-3.5">
      <StudentAvatar
        name={name || "শিক্ষার্থী"}
        photoUrl={photoUrl}
        size="lg"
        shape="rounded"
        className="border-2 border-bd-green-700/35 shadow-xs"
      />

      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <p className="text-xs font-bold text-text-primary">
            শিক্ষার্থীর প্রোফাইল ছবি (আইডি কার্ড, ফলাফল কার্ড ও সনদপত্র)
          </p>
          <p className="text-micro text-text-secondary">
            ক্যামেরা দিয়ে ছবি তুলুন বা গ্যালারি থেকে আপলোড করুন (স্বয়ংক্রিয়ভাবে ৩০
            KB-এর নিচে রিসাইজ হবে)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="user"
            onChange={(e) => {
              void handleFileSelect(e);
            }}
            className="hidden"
            aria-label="ক্যামেরা দিয়ে ছবি তুলুন"
          />
          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              void handleFileSelect(e);
            }}
            className="hidden"
            aria-label="গ্যালারি থেকে ছবি আপলোড করুন"
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => cameraRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <span>{busy ? "প্রসেস হচ্ছে…" : "ক্যামেরা"}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => galleryRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg bg-surface hover:bg-bg-secondary border border-border text-text-primary text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <span>গ্যালারি / ফাইল</span>
          </button>

          {photoUrl && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPhotoError("");
                onChange("");
              }}
              className="inline-flex items-center justify-center px-2.5 py-1.5 min-h-[38px] rounded-lg bg-danger-subtle border border-danger/30 text-danger text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              ছবি মুছুন
            </button>
          )}
        </div>

        {photoError && (
          <p role="alert" className="text-xs font-semibold text-danger">
            {photoError}
          </p>
        )}
      </div>
    </div>
  );
}
