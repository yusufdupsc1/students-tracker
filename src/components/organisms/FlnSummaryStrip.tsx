import type { FLNCoverageKpis } from "../../lib/flnAnalytics";
import { toBn } from "../../lib/numerals";
import { FlnSummaryCard } from "../molecules/FlnSummaryCard";

export interface FlnSummaryStripProps {
  readonly coverage: FLNCoverageKpis;
  readonly totalStudents: number;
}

/**
 * 3-card KPI overview strip organism for FLN Command Center.
 */
export function FlnSummaryStrip({
  coverage,
  totalStudents,
}: FlnSummaryStripProps) {
  const avgLabel =
    coverage.avgScorePct != null ? `${toBn(coverage.avgScorePct)}%` : "—";

  return (
    <section
      aria-label="FLN দক্ষতা সারসংক্ষেপ"
      className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4"
    >
      <FlnSummaryCard
        label="মূল্যায়িত শিক্ষার্থী"
        value={`${toBn(coverage.evaluatedStudents)}/${toBn(totalStudents)}`}
        subtitle="নির্বাচিত বিষয় ও পর্যায়ে মূল্যায়ন সম্পন্ন"
        tone="accent"
        valueClassName="text-accent"
      />
      <FlnSummaryCard
        label="গড় FLN স্কোর"
        value={avgLabel}
        subtitle="মূল্যায়িত শিক্ষার্থীদের অর্জিত গড় শতাংশ"
        tone="default"
        valueClassName="text-text-primary"
      />
      <FlnSummaryCard
        label="রিমিডিয়াল প্রয়োজন (<৪০%)"
        value={`${toBn(coverage.atRiskStudents)} জন`}
        subtitle="নিবিড় সহয়তা ও অনুশীলন প্রয়োজন"
        tone="danger"
        valueClassName="text-danger"
      />
    </section>
  );
}
