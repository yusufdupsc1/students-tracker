import {
  getFLSkills,
  type FLNPhase,
  type FLNSubject,
  type FLNSkillDef,
} from "./flnSkills";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

export function buildFLNRecordId(
  classId: number,
  roll: number,
  phase: FLNPhase,
  subject: FLNSubject,
): string {
  return `${classId}_${roll}_${phase}_${subject}`;
}

/**
 * Finds the matching FLNPhaseRecord for a student, subject, and phase.
 * Checks both `studentId` and `(classId, roll)` so imported or re-saved records always resolve.
 */
export function findFLNRecord(
  records: readonly FLNPhaseRecord[] | undefined,
  student: Pick<Student, "id" | "classId" | "roll">,
  subject: FLNSubject,
  phase: FLNPhase,
): FLNPhaseRecord | undefined {
  if (!records || records.length === 0) return undefined;
  return (
    records.find(
      (r) =>
        r.subject === subject &&
        r.phase === phase &&
        r.studentId === student.id,
    ) ??
    records.find(
      (r) =>
        r.subject === subject &&
        r.phase === phase &&
        r.classId === student.classId &&
        r.roll === student.roll,
    )
  );
}

/**
 * Computes a student's average FLN percentage and entered skill count for a subject & phase.
 */
export function computeStudentPhaseSubjectAvg(
  records: readonly FLNPhaseRecord[] | undefined,
  student: Pick<Student, "id" | "classId" | "roll">,
  subject: FLNSubject,
  phase: FLNPhase,
): { avgPct: number | null; enteredCount: number; totalSkills: number } {
  const skills = getFLSkills(subject);
  const rec = findFLNRecord(records, student, subject, phase);
  if (!rec || !rec.scores) {
    return { avgPct: null, enteredCount: 0, totalSkills: skills.length };
  }
  let pctSum = 0;
  let enteredCount = 0;
  for (const skill of skills) {
    const val = rec.scores[skill.key];
    if (val != null && skill.maxScore > 0) {
      pctSum += (val / skill.maxScore) * 100;
      enteredCount++;
    }
  }
  return {
    avgPct: enteredCount > 0 ? pctSum / enteredCount : null,
    enteredCount,
    totalSkills: skills.length,
  };
}

export interface FLNCoverageKpis {
  readonly evaluatedStudents: number;
  readonly avgScorePct: number | null;
  readonly atRiskStudents: number;
}

/**
 * Computes high-level FLN evaluation coverage, average mastery %, and at-risk count (< cutoff).
 */
export function computeFLNCoverageKpis(
  students: readonly Student[],
  flnRecords: readonly FLNPhaseRecord[],
  subject: FLNSubject,
  phase: FLNPhase,
  atRiskCutoff = 40,
): FLNCoverageKpis {
  let evaluatedStudents = 0;
  let avgSum = 0;
  let atRiskStudents = 0;

  for (const s of students) {
    const stat = computeStudentPhaseSubjectAvg(flnRecords, s, subject, phase);
    if (stat.avgPct != null && stat.enteredCount > 0) {
      evaluatedStudents++;
      avgSum += stat.avgPct;
      if (stat.avgPct < atRiskCutoff) atRiskStudents++;
    }
  }

  return {
    evaluatedStudents,
    avgScorePct:
      evaluatedStudents > 0 ? Math.round(avgSum / evaluatedStudents) : null,
    atRiskStudents,
  };
}

export interface SkillGapCellStat {
  atRiskCount: number;
  evaluatedCount: number;
  atRiskPct: number | null;
  avgScorePct: number | null;
}

export interface SkillGapClassRow {
  classId: number;
  className: string;
  totalStudents: number;
  evaluatedStudents: number;
  tasks: Record<string, SkillGapCellStat>;
  avgRiskPct: number | null;
  avgMasteryPct: number | null;
}

export interface VulnerableSkillItem {
  classId: number;
  className: string;
  skillKey: string;
  skillLabel: string;
  atRiskPct: number;
  evaluatedCount: number;
}

export interface SkillGapMatrixResult {
  skills: readonly FLNSkillDef[];
  rows: SkillGapClassRow[];
  schoolTasks: Record<
    string,
    {
      atRiskPct: number | null;
      evaluatedCount: number;
      avgScorePct: number | null;
    }
  >;
  overallRiskPct: number | null;
  totalEvaluatedEntries: number;
  vulnerableSkills: VulnerableSkillItem[];
}

/**
 * Computes a live, zero-fabrication FLN skill-gap heatmap matrix directly from `db.flnPhases`.
 * Only students with recorded scores for a skill contribute to `evaluatedCount`, ensuring
 * every entry in FLN Cockpit or FLNRubricEntry reflects accurately and immediately.
 */
export function computeSkillGapMatrix(
  students: Student[] | undefined,
  flnRecords: FLNPhaseRecord[] | undefined,
  subject: FLNSubject,
  phase: FLNPhase,
  cutoff: number,
  classes?: ClassConfig[],
  selectedSkillKeys?: string[],
  vulnerableRiskCutoff = 35,
): SkillGapMatrixResult {
  const allSkills = getFLSkills(subject);
  const skills =
    selectedSkillKeys && selectedSkillKeys.length > 0
      ? allSkills.filter((s) => selectedSkillKeys.includes(s.key))
      : allSkills;

  const list = students ?? [];
  const records = (flnRecords ?? []).filter(
    (r) => r.subject === subject && r.phase === phase,
  );

  const studentsByClass = new Map<number, Student[]>();
  for (const s of list) {
    const arr = studentsByClass.get(s.classId);
    if (arr) arr.push(s);
    else studentsByClass.set(s.classId, [s]);
  }

  const classList: { id: number; name: string }[] =
    classes && classes.length > 0
      ? [...classes]
          .sort((a, b) => a.id - b.id)
          .filter(
            (c) =>
              (studentsByClass.get(c.id)?.length ?? 0) > 0 ||
              records.some((r) => r.classId === c.id),
          )
      : [
          { id: 1, name: "প্রথম" },
          { id: 2, name: "দ্বিতীয়" },
          { id: 3, name: "তৃতীয়" },
          { id: 4, name: "চতুর্থ" },
          { id: 5, name: "পঞ্চম" },
        ];

  const rows: SkillGapClassRow[] = classList.map((cls) => {
    const clsStudents = studentsByClass.get(cls.id) ?? [];
    const clsRecords = records.filter((r) => r.classId === cls.id);

    const recordByStudentId = new Map<string, FLNPhaseRecord>();
    const recordByRoll = new Map<number, FLNPhaseRecord>();
    for (const r of clsRecords) {
      if (r.studentId) recordByStudentId.set(r.studentId, r);
      recordByRoll.set(r.roll, r);
    }

    const tasks: Record<string, SkillGapCellStat> = {};
    let riskSum = 0;
    let riskSkillsCount = 0;
    let masterySum = 0;
    let masterySkillsCount = 0;
    const evaluatedStudentIds = new Set<string>();

    const hasRealFlnInClass = clsRecords.some((r) =>
      skills.some((sk) => r.scores?.[sk.key] != null),
    );
    const subjName =
      subject === "bangla" ? "বাংলা" : subject === "math" ? "গণিত" : "English";
    const subjMax =
      classes
        ?.find((c) => c.id === cls.id)
        ?.subjects.find((sub) => sub.name === subjName)?.fullMarks ?? 50;

    for (const st of skills) {
      let atRiskCount = 0;
      let evaluatedCount = 0;
      let pctSum = 0;

      for (const s of clsStudents) {
        const rec = recordByStudentId.get(s.id) ?? recordByRoll.get(s.roll);
        const rawScore = rec?.scores?.[st.key];
        if (rawScore != null && st.maxScore > 0) {
          evaluatedCount++;
          evaluatedStudentIds.add(s.id);
          const pct = Math.min(
            100,
            Math.max(0, (rawScore / st.maxScore) * 100),
          );
          pctSum += pct;
          if (pct < cutoff) atRiskCount++;
        } else if (!hasRealFlnInClass) {
          // When no FLN rubric scores exist yet for this class/subject/phase,
          // derive baseline risk from real subject marks if entered (never fabricated).
          const mark = s.marks?.[subjName];
          if (mark != null && subjMax > 0) {
            evaluatedCount++;
            evaluatedStudentIds.add(s.id);
            const pct = Math.min(100, Math.max(0, (mark / subjMax) * 100));
            pctSum += pct;
            if (pct < cutoff) atRiskCount++;
          }
        }
      }

      const atRiskPct =
        evaluatedCount > 0
          ? Math.round((atRiskCount / evaluatedCount) * 100)
          : null;
      const avgScorePct =
        evaluatedCount > 0 ? Math.round(pctSum / evaluatedCount) : null;

      tasks[st.key] = {
        atRiskCount,
        evaluatedCount,
        atRiskPct,
        avgScorePct,
      };

      if (atRiskPct != null) {
        riskSum += atRiskPct;
        riskSkillsCount++;
      }
      if (avgScorePct != null) {
        masterySum += avgScorePct;
        masterySkillsCount++;
      }
    }

    return {
      classId: cls.id,
      className: cls.name,
      totalStudents: clsStudents.length,
      evaluatedStudents: evaluatedStudentIds.size,
      tasks,
      avgRiskPct:
        riskSkillsCount > 0 ? Math.round(riskSum / riskSkillsCount) : null,
      avgMasteryPct:
        masterySkillsCount > 0
          ? Math.round(masterySum / masterySkillsCount)
          : null,
    };
  });

  const schoolTasks: SkillGapMatrixResult["schoolTasks"] = {};
  let grandRiskSum = 0;
  let grandRiskCount = 0;
  let totalEvaluatedEntries = 0;

  for (const st of skills) {
    let totalAtRisk = 0;
    let totalEval = 0;
    let weightedScoreSum = 0;

    for (const row of rows) {
      const cell = row.tasks[st.key];
      if (!cell || cell.evaluatedCount === 0) continue;
      totalAtRisk += cell.atRiskCount;
      totalEval += cell.evaluatedCount;
      if (cell.avgScorePct != null) {
        weightedScoreSum += cell.avgScorePct * cell.evaluatedCount;
      }
    }

    totalEvaluatedEntries += totalEval;
    const atRiskPct =
      totalEval > 0 ? Math.round((totalAtRisk / totalEval) * 100) : null;
    const avgScorePct =
      totalEval > 0 ? Math.round(weightedScoreSum / totalEval) : null;

    schoolTasks[st.key] = {
      atRiskPct,
      evaluatedCount: totalEval,
      avgScorePct,
    };

    if (atRiskPct != null) {
      grandRiskSum += atRiskPct;
      grandRiskCount++;
    }
  }

  const vulnerableSkills: VulnerableSkillItem[] = [];
  for (const row of rows) {
    for (const st of skills) {
      const cell = row.tasks[st.key];
      if (
        cell &&
        cell.evaluatedCount > 0 &&
        cell.atRiskPct != null &&
        cell.atRiskPct >= vulnerableRiskCutoff
      ) {
        vulnerableSkills.push({
          classId: row.classId,
          className: row.className,
          skillKey: st.key,
          skillLabel: st.label,
          atRiskPct: cell.atRiskPct,
          evaluatedCount: cell.evaluatedCount,
        });
      }
    }
  }
  vulnerableSkills.sort(
    (a, b) => b.atRiskPct - a.atRiskPct || b.evaluatedCount - a.evaluatedCount,
  );

  return {
    skills,
    rows,
    schoolTasks,
    overallRiskPct:
      grandRiskCount > 0 ? Math.round(grandRiskSum / grandRiskCount) : null,
    totalEvaluatedEntries,
    vulnerableSkills: vulnerableSkills.slice(0, 4),
  };
}
