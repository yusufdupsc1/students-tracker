import { useEffect, useMemo, useRef, useState } from "react";
import type { Actor } from "../auth/policy";
import { useToast } from "../contexts/ToastContext";
import { generateUuidV7 } from "../domain/ids";
import { getActiveSubjects, getStudentTermMarks } from "../lib/calculations";
import { getFLSkills, type FLNPhase, type FLNSubject } from "../lib/flnSkills";
import type { ClassConfig, Student, TermKey } from "../types";
import { useFlnEntryData } from "./useFlnEntryData";
import { useInFlightAction } from "./useInFlightAction";
import { useOptionalVerifiedActor } from "./useVerifiedActor";

export type FlnModalEntryMode = "marks" | "rubric";

export interface UseFlnModalControllerParams {
  readonly initialStudentId?: string | undefined;
  readonly initialClassId: number;
  readonly students: Student[];
  readonly classes: ClassConfig[];
  readonly onClose: () => void;
  readonly actor?: Actor | null | undefined;
}

export function useFlnModalController({
  initialStudentId,
  initialClassId,
  students,
  classes,
  onClose,
  actor,
}: UseFlnModalControllerParams) {
  const { show } = useToast();
  const verifiedActor = useOptionalVerifiedActor(actor);

  const [selectedClassId, setSelectedClassId] = useState(initialClassId);
  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === selectedClassId)
        .sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students, selectedClassId],
  );

  const [selectedStudentId, setSelectedStudentId] = useState(
    () => initialStudentId || classStudents[0]?.id || "",
  );
  const [entryMode, setEntryMode] = useState<FlnModalEntryMode>("marks");
  const [term, setTerm] = useState<TermKey>("term1");
  const [flnSubject, setFlnSubject] = useState<FLNSubject>("bangla");
  const [flnPhase, setFlnPhase] = useState<FLNPhase>("baseline");
  const [rawMarks, setRawMarks] = useState<Record<string, string>>({});
  const [rawRubric, setRawRubric] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const submitOpIdRef = useRef<string | null>(null);

  const classConfig = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId],
  );
  const activeSubjects = useMemo(
    () => (classConfig ? getActiveSubjects(classConfig) : []),
    [classConfig],
  );
  const student = useMemo(
    () =>
      classStudents.find((s) => s.id === selectedStudentId) ?? classStudents[0],
    [classStudents, selectedStudentId],
  );

  useEffect(() => {
    const first = classStudents[0];
    if (first && !classStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(first.id);
    }
  }, [classStudents, selectedStudentId]);

  const { existingFlnRecord, saveTermMarks, saveFlnRubric } = useFlnEntryData(
    student,
    flnPhase,
    flnSubject,
  );

  useEffect(() => {
    setError("");
    if (!student) {
      setRawMarks({});
      return;
    }
    const existing = getStudentTermMarks(student, term);
    const next: Record<string, string> = {};
    for (const sub of activeSubjects) {
      const m = existing[sub.name];
      next[sub.name] = m == null ? "" : String(m);
    }
    setRawMarks(next);
  }, [student, term, activeSubjects]);

  useEffect(() => {
    setError("");
    const next: Record<string, string> = {};
    for (const sk of getFLSkills(flnSubject)) {
      const v = existingFlnRecord?.scores?.[sk.key];
      next[sk.key] = v == null ? "" : String(v);
    }
    setRawRubric(next);
  }, [student?.id, flnSubject, flnPhase, existingFlnRecord]);

  const skills = useMemo(() => getFLSkills(flnSubject), [flnSubject]);

  const saveMarksAction = useInFlightAction(async () => {
    setError("");
    if (!student || !classConfig) return;
    if (!verifiedActor) {
      setError("নম্বর সংরক্ষণের জন্য লগইন প্রয়োজন");
      return;
    }
    try {
      const opId = submitOpIdRef.current ?? generateUuidV7();
      submitOpIdRef.current = opId;
      await saveTermMarks(verifiedActor, {
        studentId: student.id,
        classConfig,
        term,
        rawMarks,
        requireAtLeastOne: true,
        expectedVersion: student.version,
        opId,
      });
      submitOpIdRef.current = null;
      show(`${student.name} — নম্বর সংরক্ষিত হয়েছে ✓`, "success");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "সংরক্ষণে সমস্যা হয়েছে");
    }
  });

  const saveRubricAction = useInFlightAction(async () => {
    setError("");
    if (!student) return;
    if (!verifiedActor) {
      setError("রুব্রিক সংরক্ষণের জন্য লগইন প্রয়োজন");
      return;
    }
    try {
      const opId = submitOpIdRef.current ?? generateUuidV7();
      submitOpIdRef.current = opId;
      await saveFlnRubric(verifiedActor, {
        student,
        phase: flnPhase,
        subject: flnSubject,
        rawScores: rawRubric,
        requireAtLeastOne: true,
        opId,
      });
      submitOpIdRef.current = null;
      show(`${student.name} — FLN রুব্রিক সংরক্ষিত হয়েছে ✓`, "success");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "সংরক্ষণে সমস্যা হয়েছে");
    }
  });

  return {
    selectedClassId,
    setSelectedClassId,
    classStudents,
    student,
    setSelectedStudentId,
    entryMode,
    setEntryMode,
    term,
    setTerm,
    flnSubject,
    setFlnSubject,
    flnPhase,
    setFlnPhase,
    rawMarks,
    setRawMarks,
    rawRubric,
    setRawRubric,
    error,
    activeSubjects,
    skills,
    saving: saveMarksAction.inFlight || saveRubricAction.inFlight,
    runSaveMarks: saveMarksAction.run,
    runSaveRubric: saveRubricAction.run,
  };
}
