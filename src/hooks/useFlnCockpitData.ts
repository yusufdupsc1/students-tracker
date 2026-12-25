import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { DEFAULT_CLASSES } from "../db/seed";
import { db } from "../db/schema";
import { computeFLNCoverageKpis } from "../lib/flnAnalytics";
import type { FLNPhase, FLNSubject } from "../lib/flnSkills";
import { SCHOOL_ID } from "../lib/schoolScope";
import { useDbFallbackTimeout } from "./useDbFallbackTimeout";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

const EMPTY_STUDENTS: Student[] = [];
const EMPTY_FLN: FLNPhaseRecord[] = [];

export interface FlnClassProgressItem {
  readonly id: number;
  readonly name: string;
  readonly total: number;
  readonly baseline: number;
  readonly midline: number;
  readonly endline: number;
}

/**
 * Data & KPI aggregation hook for the FLN Command Center page.
 */
export function useFlnCockpitData(subject: FLNSubject, phase: FLNPhase) {
  const { profile } = useAuth();
  const activeSchoolId = profile?.school_id || SCHOOL_ID;
  const dbTimedOut = useDbFallbackTimeout(2500);

  const school = useLiveQuery(() => db.school.get("school"));

  const rawClasses = useLiveQuery(
    () => db.classes.where("schoolId").equals(activeSchoolId).toArray(),
    [activeSchoolId],
  );
  const classes: ClassConfig[] | undefined = useMemo(() => {
    if (rawClasses && rawClasses.length > 0) {
      return [...rawClasses].sort((a, b) => a.id - b.id);
    }
    return dbTimedOut ? DEFAULT_CLASSES : rawClasses;
  }, [rawClasses, dbTimedOut]);

  const rawStudents = useLiveQuery(
    () => db.students.where("schoolId").equals(activeSchoolId).toArray(),
    [activeSchoolId],
  );
  const students = useMemo(
    () => rawStudents ?? (dbTimedOut ? EMPTY_STUDENTS : undefined),
    [rawStudents, dbTimedOut],
  );

  const rawFlnRecords = useLiveQuery(
    () => db.flnPhases.where("schoolId").equals(activeSchoolId).toArray(),
    [activeSchoolId],
  );
  const flnRecords = useMemo(
    () => rawFlnRecords ?? (dbTimedOut ? EMPTY_FLN : undefined),
    [rawFlnRecords, dbTimedOut],
  );

  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  useEffect(() => {
    if (selectedClassId == null && classes && classes.length > 0) {
      const first = classes[0];
      if (first) setSelectedClassId(first.id);
    }
  }, [classes, selectedClassId]);

  const coverage = useMemo(
    () =>
      computeFLNCoverageKpis(
        students ?? EMPTY_STUDENTS,
        flnRecords ?? EMPTY_FLN,
        subject,
        phase,
      ),
    [students, flnRecords, subject, phase],
  );

  const classProgress: FlnClassProgressItem[] = useMemo(() => {
    const list = students ?? EMPTY_STUDENTS;
    const records = flnRecords ?? EMPTY_FLN;
    return (classes ?? []).map((cls) => {
      const clsStudents = list.filter((s) => s.classId === cls.id);
      const countPhase = (p: FLNPhase) => {
        const coveredIds = new Set(
          records
            .filter(
              (r) =>
                r.classId === cls.id &&
                r.subject === subject &&
                r.phase === p &&
                Object.values(r.scores ?? {}).some((v) => v != null),
            )
            .map((r) => r.studentId),
        );
        return coveredIds.size;
      };
      return {
        id: cls.id,
        name: cls.name,
        total: clsStudents.length,
        baseline: countPhase("baseline"),
        midline: countPhase("midline"),
        endline: countPhase("endline"),
      };
    });
  }, [classes, students, flnRecords, subject]);

  return {
    loading: !classes || !students || !flnRecords,
    activeSchoolId,
    schoolName: school?.name,
    classes: classes ?? [],
    students: students ?? EMPTY_STUDENTS,
    flnRecords: flnRecords ?? EMPTY_FLN,
    selectedClassId,
    setSelectedClassId,
    coverage,
    classProgress,
  };
}
