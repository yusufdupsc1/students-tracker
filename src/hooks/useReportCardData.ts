import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../db/schema";
import {
  DEFAULT_CLASSES,
  DEFAULT_GRADING_SCALE,
  DEFAULT_SCHOOL,
} from "../db/seed";
import { parseAppSearchParams } from "../lib/lightweightParsers";
import { SCHOOL_ID } from "../lib/schoolScope";
import {
  calculateAnnualMeritRank,
  calculateAnnualSummary,
  calculateAverage,
  calculateMeritRank,
  calculateResult,
  calculateTotal,
  generateWhatsAppMessage,
  lookupGpaAndGrade,
} from "../lib/calculations";
import { computeStudentAttendanceRate } from "../lib/attendance";
import { TERM_LABELS } from "../lib/navigation";
import { incompleteStudents } from "../lib/reportCard";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  Student,
} from "../types";
import { useDbFallbackTimeout } from "./useDbFallbackTimeout";

const EMPTY_STUDENTS: Student[] = [];
const EMPTY_ATTENDANCE: AttendanceRecord[] = [];
const EMPTY_FLN: FLNPhaseRecord[] = [];

export type ReportTerm = "term1" | "term2" | "term3" | "annual";

export function useReportCardData() {
  const { profile } = useAuth();
  const schoolId = profile?.school_id || SCHOOL_ID;
  const [params, setParams] = useSearchParams();

  const [classId, setClassId] = useState<number>(
    () => parseAppSearchParams(params).classId ?? 1,
  );
  const [studentId, setStudentId] = useState<string>(
    () => parseAppSearchParams(params).studentId ?? "",
  );
  const [roll, setRoll] = useState<string>(() => {
    const r = parseAppSearchParams(params).roll;
    return r ? String(r) : "";
  });
  const [batch, setBatch] = useState(false);
  const [term, setTerm] = useState<ReportTerm>(
    () => parseAppSearchParams(params).term ?? "term1",
  );

  const dbTimedOut = useDbFallbackTimeout(2500);

  const allClassesRaw = useLiveQuery(
    () => db.classes.orderBy("id").toArray(),
    [],
    [] as ClassConfig[],
  );
  const allClasses =
    allClassesRaw.length > 0
      ? allClassesRaw
      : dbTimedOut
        ? DEFAULT_CLASSES
        : allClassesRaw;

  const classConfigRaw = useLiveQuery(
    () =>
      schoolId
        ? db.classes
            .where("schoolId")
            .equals(schoolId)
            .and((c) => c.id === classId)
            .first()
        : db.classes.get(classId),
    [schoolId, classId],
  );
  const classConfig =
    classConfigRaw ??
    (dbTimedOut
      ? (DEFAULT_CLASSES.find((c) => c.id === classId) ?? DEFAULT_CLASSES[0])
      : undefined);

  const studentsRaw = useLiveQuery(
    () =>
      schoolId
        ? db.students
            .where("schoolId")
            .equals(schoolId)
            .and((s) => s.classId === classId)
            .toArray()
        : db.students.where("classId").equals(classId).toArray(),
    [schoolId, classId],
  );
  const students = useMemo(
    () => studentsRaw ?? (dbTimedOut ? EMPTY_STUDENTS : undefined),
    [studentsRaw, dbTimedOut],
  );

  const scaleRaw = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const scale =
    scaleRaw && scaleRaw.length > 0
      ? scaleRaw
      : dbTimedOut
        ? DEFAULT_GRADING_SCALE
        : scaleRaw;

  const schoolRaw = useLiveQuery(() => db.school.get("school"));
  const school = schoolRaw ?? (dbTimedOut ? DEFAULT_SCHOOL : undefined);

  const flnRecordsRaw = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );
  const flnRecords = useMemo(() => flnRecordsRaw ?? EMPTY_FLN, [flnRecordsRaw]);

  const attendanceRaw = useLiveQuery(
    () =>
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : db.attendance.toArray(),
    [schoolId],
  );
  const attendanceRecords = useMemo(
    () => attendanceRaw ?? EMPTY_ATTENDANCE,
    [attendanceRaw],
  );

  const sorted = useMemo(
    () => [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students],
  );

  const ranks = useMemo(() => {
    if (!classConfig || !students) return {};
    if (term === "annual") {
      return scale
        ? calculateAnnualMeritRank(
            students,
            classConfig,
            scale,
            school?.termWeights,
          )
        : {};
    }
    return calculateMeritRank(students, classConfig, term);
  }, [students, classConfig, term, scale, school?.termWeights]);

  const selected = useMemo(() => {
    if (sorted.length === 0) return undefined;
    if (studentId) {
      const m = sorted.find((s) => s.id === studentId);
      if (m) return m;
    }
    if (roll) {
      const r = sorted.find((s) => s.roll === Number(roll));
      if (r) return r;
    }
    return sorted[0];
  }, [sorted, studentId, roll]);

  useEffect(() => {
    if (selected && selected.id !== studentId) setStudentId(selected.id);
  }, [selected, studentId]);

  const lastWrittenParamsRef = useRef<string | null>(null);
  useEffect(() => {
    const raw = params.toString();
    if (raw === lastWrittenParamsRef.current) return;
    const parsed = parseAppSearchParams(params);
    if (parsed.classId !== undefined) {
      const nextClassId = parsed.classId;
      setClassId((prev) => (nextClassId !== prev ? nextClassId : prev));
    }
    if (parsed.studentId !== undefined) setStudentId(parsed.studentId);
    if (parsed.roll !== undefined) setRoll(String(parsed.roll));
    if (parsed.term !== undefined) setTerm(parsed.term);
  }, [params]);

  useEffect(() => {
    if (!students) return;
    const next = new URLSearchParams();
    next.set("classId", String(classId));
    if (term !== "term1") next.set("term", term);
    if (!batch && selected?.id) {
      next.set("studentId", selected.id);
      if (selected.roll) next.set("roll", String(selected.roll));
    }
    const nextStr = next.toString();
    if (params.toString() !== nextStr) {
      lastWrittenParamsRef.current = nextStr;
      setParams(next, { replace: true });
    }
  }, [
    classId,
    term,
    batch,
    selected?.id,
    selected?.roll,
    students,
    params,
    setParams,
  ]);

  const targets = batch ? sorted : selected ? [selected] : [];

  const batchIncomplete = useMemo(() => {
    if (!batch || !classConfig || !scale) return [];
    if (term === "annual") {
      return sorted.filter(
        (s) =>
          calculateAnnualSummary(s, classConfig, scale, school?.termWeights)
            .result === "Incomplete",
      );
    }
    return sorted.filter(
      (s) => calculateResult(s, classConfig, scale, term) === "Incomplete",
    );
  }, [batch, classConfig, scale, sorted, term, school?.termWeights]);

  const getPreflightIncomplete = () => {
    if (!classConfig) return [];
    return incompleteStudents(targets, classConfig, term, flnRecords);
  };

  const buildGuardianWhatsAppDraft = (st: Student): string => {
    if (!classConfig || !scale || !school) return "";
    const activeSubjects = classConfig.subjects.filter((s) => s.fullMarks > 0);
    const totalFull = activeSubjects.reduce((sum, s) => sum + s.fullMarks, 0);
    const isAnnual = term === "annual";
    const annual = isAnnual
      ? calculateAnnualSummary(st, classConfig, scale, school.termWeights)
      : null;
    const total = isAnnual
      ? Math.round(((annual?.weightedAvgPct ?? 0) / 100) * totalFull)
      : calculateTotal(st, classConfig, term);
    const avgPct = isAnnual
      ? (annual?.weightedAvgPct ?? 0)
      : calculateAverage(st, classConfig, term);
    const { gpa, grade } =
      isAnnual && annual ? annual : lookupGpaAndGrade(avgPct, scale);
    const stRecords = attendanceRecords.filter((r) => r.studentId === st.id);
    const attPct = computeStudentAttendanceRate(st, stRecords).pct;
    return generateWhatsAppMessage({
      student: st,
      termTitle: TERM_LABELS[term] ?? term,
      total,
      avgPct,
      gpa,
      grade,
      merit: ranks[st.id],
      schoolName: school.name,
      attendancePct: attPct,
    });
  };

  return {
    loading: !classConfig || !students || !scale || !school,
    allClasses,
    classConfig,
    students,
    sorted,
    scale,
    school,
    flnRecords,
    attendanceRecords,
    ranks,
    classId,
    setClassId,
    studentId,
    setStudentId,
    setRoll,
    batch,
    setBatch,
    term,
    setTerm,
    selected,
    targets,
    batchIncomplete,
    getPreflightIncomplete,
    buildGuardianWhatsAppDraft,
  };
}
