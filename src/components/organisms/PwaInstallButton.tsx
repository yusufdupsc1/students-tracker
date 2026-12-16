import { useState } from "react";
import { useInstallPrompt } from "../../hooks/useInstallPrompt";
import { DownloadIcon } from "../atoms";

export interface PwaInstallButtonProps {
  readonly variant?: "sidebar" | "drawer";
}

/**
 * Permanent manual PWA install trigger with native 1-tap prompt and iOS/Android fallback guide.
 */
export function PwaInstallButton({
  variant = "drawer",
}: PwaInstallButtonProps) {
  const { canPrompt, isStandalone, isIos, install } = useInstallPrompt();
  const [showGuide, setShowGuide] = useState(false);

  if (isStandalone) return null;

  const handleClick = () => {
    if (canPrompt) {
      void install();
      return;
    }
    setShowGuide((prev) => !prev);
  };

  const isSidebar = variant === "sidebar";

  return (
    <div className={isSidebar ? "mb-2" : "mt-3"}>
      <button
        type="button"
        onClick={handleClick}
        aria-expanded={!canPrompt ? showGuide : undefined}
        className={
          isSidebar
            ? "w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-300/30 text-white text-xs font-heading font-bold transition-all touch-manipulation active:scale-95"
            : "w-full min-h-[46px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700 text-bd-green-900 dark:text-emerald-200 text-sm font-heading font-bold transition-all touch-manipulation active:scale-95"
        }
      >
        <DownloadIcon size={16} />
        <span>অ্যাপ ইনস্টল করুন (PWA)</span>
      </button>

      {showGuide && !canPrompt && (
        <div
          className={
            isSidebar
              ? "mt-2 p-2.5 rounded-xl bg-black/25 border border-white/15 text-xs text-emerald-50 leading-relaxed"
              : "mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
          }
        >
          {isIos ? (
            <p>
              Safari-র নিচে <strong>Share</strong> আইকনে ট্যাপ করে{" "}
              <strong>&ldquo;Add to Home Screen&rdquo;</strong> নির্বাচন করুন।
            </p>
          ) : (
            <p>
              ব্রাউজারের উপরের মেনু (<strong>⋮</strong>) ট্যাপ করে{" "}
              <strong>&ldquo;Install app&rdquo;</strong> বা{" "}
              <strong>&ldquo;Add to Home screen&rdquo;</strong> নির্বাচন করুন।
            </p>
          )}
        </div>
      )}
    </div>
  );
}
