import type { SkillGapMatrixResult } from "../../lib/flnAnalytics";
import { toBn } from "../../lib/numerals";
import { SparklesIcon } from "../atoms";

/**
 * Remedial intervention priority cards below the FLN skill-gap heatmap matrix.
 */
export function SkillGapRemedialList({
  matrix,
}: {
  readonly matrix: SkillGapMatrixResult;
}) {
  if (matrix.vulnerableSkills.length === 0) {
    return (
      <p className="text-xs text-text-secondary leading-relaxed">
        {matrix.totalEvaluatedEntries === 0
          ? "এখনও এই বিষয়ের জন্য কোনো FLN রুব্রিক নম্বর এন্ট্রি হয়নি। উপরের টেবিলে নম্বর দিলে সাথে সাথে হিটম্যাপ তৈরি হবে।"
          : "বর্তমান কাটঅফের নিচে কোনো উচ্চ-ঝুঁকিপূর্ণ দক্ষতা শনাক্ত হয়নি।"}
      </p>
    );
  }

  return (
    <div className="rounded-2xl border border-warning/40 bg-warning-subtle/50 p-4">
      <div className="flex items-center gap-2 text-sm font-heading font-bold text-warning mb-2.5">
        <SparklesIcon size={15} className="text-warning" />
        <span>রিমিডিয়াল ইন্টারভেনশন অগ্রাধিকার</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {matrix.vulnerableSkills.map((v) => (
          <div
            key={`${v.classId}_${v.skillKey}`}
            className="rounded-xl bg-surface border border-warning/30 p-3 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-text-primary break-words">
                {v.className} শ্রেণি • {v.skillLabel}
              </div>
              <div className="text-micro text-text-secondary mt-0.5 tabular-nums">
                মূল্যায়ন: {toBn(v.evaluatedCount)} জন
              </div>
            </div>
            <span className="text-xs font-bold text-danger bg-danger-subtle px-2.5 py-1 rounded-full border border-danger/30 shrink-0 tabular-nums whitespace-nowrap">
              {toBn(v.atRiskPct)}% ঝুঁকিপূর্ণ
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
