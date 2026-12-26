import { useEffect, useMemo, useState } from "react";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  School,
  Student,
} from "../../types";
import type { ReportTerm } from "../../hooks/useReportCardData";
import { toBn } from "../../lib/numerals";
import { ReportCardSheet } from "./ReportCardSheet";

const INITIAL_BATCH_CHUNK = 6;
const EMPTY_ATT: AttendanceRecord[] = [];
const EMPTY_FLN: FLNPhaseRecord[] = [];

export interface ReportCardBatchStackProps {
  readonly targets: readonly Student[];
  readonly classConfig: ClassConfig;
  readonly scale: GradingScaleRow[];
  readonly school: School;
  readonly flnRecords: FLNPhaseRecord[];
  readonly attendanceRecords: AttendanceRecord[];
  readonly ranks: Record<string, number>;
  readonly term: ReportTerm;
  readonly flushAll?: boolean;
}

/**
 * High-performance ReportCard stack that pre-indexes attendance & FLN records O(M) once
 * and progressively hydrates large class batches (6 cards/frame) so mobile UI stays 60fps.
 */
export function ReportCardBatchStack({
  targets,
  classConfig,
  scale,
  school,
  flnRecords,
  attendanceRecords,
  ranks,
  term,
  flushAll = false,
}: ReportCardBatchStackProps) {
  const [visibleCount, setVisibleCount] = useState(() =>
    targets.length <= INITIAL_BATCH_CHUNK
      ? targets.length
      : INITIAL_BATCH_CHUNK,
  );

  // Pre-index attendance & FLN per student once: O(M) instead of O(N*M)
  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of attendanceRecords) {
      const list = map.get(r.studentId);
      if (list) list.push(r);
      else map.set(r.studentId, [r]);
    }
    return map;
  }, [attendanceRecords]);

  const flnByStudent = useMemo(() => {
    const map = new Map<string, FLNPhaseRecord[]>();
    for (const r of flnRecords) {
      const list = map.get(r.studentId);
      if (list) list.push(r);
      else map.set(r.studentId, [r]);
    }
    return map;
  }, [flnRecords]);

  // Reset chunk count when switching between single and large batch
  useEffect(() => {
    if (flushAll || targets.length <= INITIAL_BATCH_CHUNK) {
      setVisibleCount(targets.length);
      return;
    }
    setVisibleCount(INITIAL_BATCH_CHUNK);
  }, [targets, flushAll]);

  // Progressively hydrate remaining batch cards without blocking mobile taps
  useEffect(() => {
    if (visibleCount >= targets.length) return;
    const rafId = window.requestAnimationFrame(() => {
      setVisibleCount((prev) =>
        Math.min(targets.length, prev + INITIAL_BATCH_CHUNK),
      );
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [visibleCount, targets.length]);

  // Guarantee 100% of cards are mounted before browser print dialog opens
  useEffect(() => {
    const onBeforePrint = () => setVisibleCount(targets.length);
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, [targets.length]);

  const slice =
    visibleCount >= targets.length ? targets : targets.slice(0, visibleCount);

  return (
    <div className="rc-print-stack space-y-6 print:space-y-0">
      {slice.map((student) => (
        <ReportCardSheet
          key={student.id}
          student={student}
          classConfig={classConfig}
          scale={scale}
          school={school}
          flnRecords={flnByStudent.get(student.id) ?? EMPTY_FLN}
          attendanceRecords={attendanceByStudent.get(student.id) ?? EMPTY_ATT}
          rank={ranks[student.id]}
          term={term}
        />
      ))}
      {visibleCount < targets.length && (
        <div className="no-print text-center py-3 text-xs font-semibold text-text-secondary">
          কার্ড লোড হচ্ছে ({toBn(visibleCount)}/{toBn(targets.length)})…
        </div>
      )}
    </div>
  );
}
