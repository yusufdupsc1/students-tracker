import { Link } from "react-router-dom";
import { DownloadIcon, LiveClock, ProgressIcon, SparklesIcon } from "../atoms";

export interface FlnCockpitHeroProps {
  readonly classId: number | null;
  readonly canExport?: boolean;
  readonly exporting?: boolean;
  readonly exportingGrowth?: boolean;
  readonly onExportFln?: () => void;
  readonly onExportGrowth?: () => void;
}

/**
 * Pure FLN Command Center hero header organism isolating LiveClock inside a leaf atom.
 */
export function FlnCockpitHero({
  classId,
  canExport = false,
  exporting = false,
  exportingGrowth = false,
  onExportFln,
  onExportGrowth,
}: FlnCockpitHeroProps) {
  return (
    <header className="rounded-2xl md:rounded-3xl border border-border bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/50 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900 p-5 md:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div className="min-w-0">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-success-subtle border border-success/30 text-success text-xs font-bold mb-2">
          <SparklesIcon size={14} className="shrink-0" />
          <span>মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান পর্যবেক্ষণ</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-text-primary">
          FLN ককপিট
        </h1>
        <p className="text-xs sm:text-sm text-text-secondary mt-1">
          দশটি মাইক্রো-দক্ষতা, ঝুঁকিপূর্ণ শিক্ষার্থী ও শ্রেণিভিত্তিক পর্যায় অগ্রগতির একীভূত
          বিশ্লেষণ
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        <div className="px-3.5 py-2 min-h-[44px] rounded-xl bg-surface border border-border flex items-center gap-2 text-xs font-semibold text-text-secondary shadow-2xs">
          <span>সময়:</span>
          <LiveClock />
        </div>
        {onExportFln && (
          <button
            type="button"
            onClick={onExportFln}
            disabled={!canExport || exporting}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-surface hover:bg-surface-muted border border-border text-text-primary text-xs sm:text-sm font-semibold transition-colors shadow-2xs disabled:opacity-50"
          >
            <DownloadIcon size={15} className="shrink-0" />
            <span>{exporting ? "তৈরি হচ্ছে…" : "FLN রিপোর্ট (.xlsx)"}</span>
          </button>
        )}
        {onExportGrowth && (
          <button
            type="button"
            onClick={onExportGrowth}
            disabled={!canExport || exportingGrowth}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-surface hover:bg-surface-muted border border-border text-text-primary text-xs sm:text-sm font-semibold transition-colors shadow-2xs disabled:opacity-50"
          >
            <ProgressIcon size={15} className="shrink-0 text-success" />
            <span>
              {exportingGrowth ? "তৈরি হচ্ছে…" : "অগ্রগতি তুলনা (.xlsx)"}
            </span>
          </button>
        )}
        <Link
          to={`/app/skill-gap${classId ? `?classId=${classId}` : ""}`}
          className="inline-flex items-center justify-center px-4 py-2 min-h-[44px] rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs sm:text-sm font-semibold transition-colors shadow-xs"
        >
          পূর্ণ হিটম্যাপ ও রিমিডিয়াল →
        </Link>
      </div>
    </header>
  );
}
