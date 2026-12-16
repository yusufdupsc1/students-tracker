import { Link } from "react-router-dom";

export interface StudentDocShortcutsProps {
  readonly classId: number;
  readonly studentId: string;
  readonly compact?: boolean | undefined;
}

/**
 * 1-click shortcut links to a specific student's ID Card, Testimonial (প্রত্যয়ন), and TC.
 */
export function StudentDocShortcuts({
  classId,
  studentId,
  compact = false,
}: StudentDocShortcutsProps) {
  const base = `/app/qr-ids?classId=${classId}&studentId=${encodeURIComponent(studentId)}`;
  const pillCls = compact
    ? "inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-micro font-bold border transition-colors whitespace-nowrap"
    : "inline-flex items-center justify-center px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap";

  return (
    <span
      className={`inline-flex flex-wrap items-center ${compact ? "gap-1" : "gap-1.5"}`}
    >
      <Link
        to={`${base}&doc=id`}
        className={`${pillCls} bg-emerald-50 dark:bg-emerald-950/50 border-bd-green-700/30 text-bd-green-900 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60`}
        title="শিক্ষার্থী আইডি কার্ড"
      >
        আইডি
      </Link>
      <Link
        to={`${base}&doc=testimonial`}
        className={`${pillCls} bg-amber-50 dark:bg-amber-950/40 border-amber-500/35 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50`}
        title="প্রত্যয়ন পত্র"
      >
        প্রত্যয়ন
      </Link>
      <Link
        to={`${base}&doc=tc`}
        className={`${pillCls} bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700`}
        title="ছাড়পত্র (Transfer Certificate)"
      >
        TC
      </Link>
    </span>
  );
}
