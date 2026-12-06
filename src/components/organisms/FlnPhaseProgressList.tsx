import type { FlnClassProgressItem } from "../../hooks/useFlnCockpitData";
import { Card } from "../atoms";
import { ClassPhaseProgressRow } from "../molecules/ClassPhaseProgressRow";

export interface FlnPhaseProgressListProps {
  readonly classProgress: readonly FlnClassProgressItem[];
  readonly selectedClassId: number | null;
  readonly onSelectClass: (classId: number) => void;
}

/**
 * Class-by-class 3-phase FLN coverage progress list organism.
 */
export function FlnPhaseProgressList({
  classProgress,
  selectedClassId,
  onSelectClass,
}: FlnPhaseProgressListProps) {
  return (
    <section aria-label="শ্রেণিভিত্তিক FLN পর্যায় অগ্রগতি">
      <Card padding="lg" className="space-y-3">
        <div>
          <h2 className="text-base sm:text-lg font-heading font-bold text-text-primary">
            শ্রেণিভিত্তিক FLN পর্যায় অগ্রগতি
          </h2>
          <p className="text-xs text-text-secondary">
            বেইজলাইন, মিডলাইন ও এন্ডলাইন এন্ট্রি সম্পন্নতার সংক্ষিপ্ত চিত্র
          </p>
        </div>
        <div className="space-y-2.5">
          {classProgress.map((row) => (
            <ClassPhaseProgressRow
              key={row.id}
              id={row.id}
              name={row.name}
              total={row.total}
              baseline={row.baseline}
              midline={row.midline}
              endline={row.endline}
              selected={selectedClassId === row.id}
              onSelect={onSelectClass}
            />
          ))}
        </div>
      </Card>
    </section>
  );
}
