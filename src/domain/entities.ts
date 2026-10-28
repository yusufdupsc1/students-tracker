/**
 * Pure domain entities using branded identifiers.
 * Zero React, zero Dexie, zero I/O.
 */

import type { FLNPhase, FLNSubject } from "./flnRubrics";
import type {
  ClassId,
  IsoDateString,
  SchoolId,
  StudentId,
  SubjectId,
  UserId,
} from "./ids";

export type TermKey = "term1" | "term2" | "term3";
export type AttendanceStatus = "present" | "absent" | "leave";
export type MTRSkillStatus = "yes" | "no" | "unassessed";
export type UserRole = "admin" | "head_teacher" | "teacher" | "viewer";

export interface TermWeights {
  readonly term1: number;
  readonly term2: number;
  readonly term3: number;
}

export interface ValidatedSubjectSlot {
  readonly id: SubjectId;
  readonly name: string;
  readonly fullMarks: number;
}

export interface ValidatedClassConfig {
  readonly schoolId: SchoolId;
  readonly id: ClassId;
  readonly name: string;
  readonly subjects: readonly ValidatedSubjectSlot[];
  readonly sections?: readonly string[] | undefined;
}

export interface ValidatedGradingScaleRow {
  readonly schoolId: SchoolId;
  readonly minPercent: number;
  readonly gpa: number;
  readonly grade: string;
  readonly remark: string;
}

export interface ValidatedSchool {
  readonly id: SchoolId;
  readonly name: string;
  readonly village: string;
  readonly postOffice: string;
  readonly upazila: string;
  readonly district: string;
  readonly termWeights?: TermWeights | undefined;
  readonly atRiskCutoff?: number | undefined;
  readonly onTrackCutoff?: number | undefined;
  readonly logoUrl?: string | undefined;
  readonly version?: number | undefined;
  readonly updatedAt?: string | undefined;
}

export type MarkValue = number | null;
export type MarkMap = Readonly<Record<string, MarkValue>>;

export interface ValidatedStudent {
  readonly schoolId: SchoolId;
  readonly id: StudentId;
  readonly classId: ClassId;
  readonly roll: number;
  readonly name: string;
  readonly attendance?: number | undefined;
  readonly marks: MarkMap;
  readonly termMarks?:
    | {
        readonly term1?: MarkMap | undefined;
        readonly term2?: MarkMap | undefined;
        readonly term3?: MarkMap | undefined;
      }
    | undefined;
  readonly gender?: "male" | "female" | "other" | undefined;
  readonly dob?: IsoDateString | undefined;
  readonly version?: number | undefined;
  readonly updatedAt?: string | undefined;
}

export interface ValidatedAttendanceRecord {
  readonly id: string;
  readonly schoolId: SchoolId;
  readonly studentId: StudentId;
  readonly classId: ClassId;
  readonly date: IsoDateString;
  readonly status: AttendanceStatus;
  readonly updatedAt: string;
  readonly version?: number | undefined;
}

export interface ValidatedFLNPhaseRecord {
  readonly id: string;
  readonly schoolId: SchoolId;
  readonly studentId: StudentId;
  readonly classId: ClassId;
  readonly roll: number;
  readonly phase: FLNPhase;
  readonly subject: FLNSubject;
  readonly scores: MarkMap;
  readonly updatedAt?: string | undefined;
  readonly version?: number | undefined;
}

export interface ValidatedMTRRecord {
  readonly schoolId: SchoolId;
  readonly id: string;
  readonly studentId: StudentId;
  readonly classId: ClassId;
  readonly roll: number;
  readonly banglaReading: MTRSkillStatus;
  readonly mathFourRules: MTRSkillStatus;
  readonly englishReading: MTRSkillStatus;
  readonly phase?: FLNPhase | undefined;
  readonly version?: number | undefined;
  readonly updatedAt?: string | undefined;
}

export interface ValidatedUser {
  readonly id: UserId;
  readonly email: string;
  readonly fullName: string;
  readonly passwordHash: string;
  readonly role: UserRole;
  readonly approved?: boolean | undefined;
  readonly assignedClassIds?: readonly ClassId[] | "all" | undefined;
  readonly schoolId: SchoolId;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly passwordChangedAt?: string | undefined;
  readonly version?: number | undefined;
}

export interface ValidatedSnapshot {
  readonly id?: number | undefined;
  readonly schoolId: SchoolId;
  readonly createdAt: string;
  readonly reason: string;
  readonly json: string;
}
