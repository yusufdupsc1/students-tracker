// Domain types — Bejkhonda School Management (1-5)

import type { AccessPrivilege } from "../auth/policy";

export type Role = "admin" | "head_teacher" | "teacher" | "viewer";
export type { AccessPrivilege };

export interface LocalProfile {
  id: string;
  email: string;
  full_name: string;
  fullName?: string | undefined;
  role: Role;
  approved?: boolean | undefined;
  assignedClassIds?: number[] | "all" | undefined;
  customPrivileges?: AccessPrivilege[] | undefined;
  school_id: string;
  schoolId?: string | undefined;
  school: School;
  created_at: string;
  createdAt?: string | undefined;
  updated_at: string;
  updatedAt?: string | undefined;
  phone?: string | undefined;
  avatarUrl?: string | undefined;
}

/** Lightweight auth user returned by useAuth() — id + email only. */
export interface LocalAuthUser {
  id: string;
  email: string;
  lastAuth?: string | undefined; // set at login, used for session expiry
}

export interface GradingScaleRow {
  schoolId?: string | undefined;
  minPercent: number;
  gpa: number;
  grade: string;
  /** Banding remark for the grade (e.g. A+ -> "অসাধারণ"). Part of the scale = single source. */
  remark: string;
  version?: number | undefined;
  updatedAt?: string | undefined;
}

export interface SubjectSlot {
  id: string;
  name: string;
  /** 0 means the slot is INACTIVE for this class. A non-zero value makes it active. */
  fullMarks: number;
}

export interface ClassConfig {
  schoolId?: string | undefined;
  /** 1..5 */
  id: number;
  /** Bengali class name, e.g. প্রথম / অপরিচিত / Custom */
  name: string;
  /** Up to 12 subject slots. A slot is active only if fullMarks > 0. */
  subjects: SubjectSlot[];
  /** Optional section/group info */
  sections?: string[] | undefined; // e.g. ["ক", "খ", "গ"]
  version?: number | undefined;
  updatedAt?: string | undefined;
  // group?: string // Science/Arts/Commerce — removed (primary school 1-5 only)
}

export interface School {
  /** UUID from local auth (fixed 'school' in lite mode) */
  id: string;
  name: string;
  village: string;
  postOffice: string;
  upazila: string;
  district: string;
  // New options aligning with app goal
  academicYear?: string | undefined; // e.g. "2025"
  session?: string | undefined; // e.g. "2025-2026"
  phone?: string | undefined;
  email?: string | undefined;
  principalName?: string | undefined;
  eiin?: string | undefined; // EIIN for secondary
  establishedYear?: string | undefined;
  logoUrl?: string | undefined; // compressed DataURL for school crest/logo (strict size cap)
  headTeacherSignatureUrl?: string | undefined; // CSP-safe DataURL for Head Teacher signature
  schoolSealUrl?: string | undefined; // CSP-safe DataURL for official school seal
  examTerms?: string[] | undefined; // e.g. ["প্রান্তিক-১", "প্রান্তিক-২", "বার্ষিক"]
  sections?: string[] | undefined; // e.g. ["ক", "খ"]
  groups?: string[] | undefined; // e.g. ["Science", "Arts", "Commerce"] (form parity only, inactive for 1-5)
  termWeights?: { term1: number; term2: number; term3: number } | undefined;
  atRiskCutoff?: number | undefined; // default 40
  onTrackCutoff?: number | undefined; // default 70
  classTeacherName?: string | undefined; // ক্লাস শিক্ষকের নাম (for print signature)
  headTeacherName?: string | undefined; // প্রধান শিক্ষকের নাম (for print signature)
  headTeacher?: string | undefined; // alias for form parity
  established?: string | undefined; // alias for form parity
  version?: number | undefined;
  updatedAt?: string | undefined;
}

export type TermKey = "term1" | "term2" | "term3";

export interface SubjectAssessmentSplit {
  formative: number | null;
  summative: number | null;
}

export interface Student {
  schoolId?: string | undefined;
  /** `${classId}_${roll}` — stable composite id. */
  id: string;
  classId: number; // 1..5
  /** Unique within the class. */
  roll: number;
  name: string;
  guardian?: string | undefined;
  village?: string | undefined;
  /** Attendance percentage. */
  attendance?: number | undefined;
  /** Subject name -> obtained mark. `null` means NOT YET ENTERED (blank, not zero). Defaults to term1. */
  marks: Record<string, number | null>;
  /** Multi-term mark dictionary for Term 1, Term 2, and Term 3 (plus NCTB formative/summative splits). */
  termMarks?:
    | {
        term1?: Record<string, number | null> | undefined;
        term2?: Record<string, number | null> | undefined;
        term3?: Record<string, number | null> | undefined;
        split?:
          | {
              term1?: Record<string, SubjectAssessmentSplit> | undefined;
              term2?: Record<string, SubjectAssessmentSplit> | undefined;
              term3?: Record<string, SubjectAssessmentSplit> | undefined;
            }
          | undefined;
      }
    | undefined;
  // New fields aligning with school goal
  section?: string | undefined; // ক/খ/গ
  group?: string | undefined; // Science/Arts/Commerce (kept for form parity, inactive for 1-5)
  gender?: "male" | "female" | "other" | undefined;
  dob?: string | undefined; // YYYY-MM-DD
  phone?: string | undefined;
  guardianPhone?: string | undefined; // guardian's WhatsApp/SMS number
  email?: string | undefined;
  bloodGroup?: string | undefined; // A+, B+ etc.
  religion?: string | undefined;
  /** NCTB 2026: Special-needs student eligible for 33% pass threshold instead of 40%. */
  specialNeeds?: boolean | undefined;
  /** Compressed CSP-safe raster data URL (JPEG/PNG/WebP) for student portrait photo. */
  photoUrl?: string | undefined;
  address?: string | undefined;
  admissionDate?: string | undefined;
  previousSchool?: string | undefined;
  version?: number | undefined;
  updatedAt?: string | undefined;
}

export type MTRSkillStatus = "yes" | "no" | "unassessed";

export interface MTRRecord {
  schoolId?: string | undefined;
  /** `${classId}_${roll}` — one competency record per student. */
  id: string;
  studentId: string;
  classId: number;
  roll: number;
  /** বাংলা সাবলীল পঠন */
  banglaReading: MTRSkillStatus;
  /** গণিত চার নিয়ম দক্ষতা */
  mathFourRules: MTRSkillStatus;
  /** English সাবলীল পঠন */
  englishReading: MTRSkillStatus;
  phase?: "baseline" | "midline" | "endline" | undefined;
  version?: number | undefined;
  updatedAt?: string | undefined;
}

export type FLNPhase = "baseline" | "midline" | "endline";

export interface FLNPhaseRecord {
  /** `${classId}_${roll}_${phase}_${subject}` */
  id: string;
  schoolId?: string | undefined;
  studentId: string;
  classId: number;
  roll: number;
  phase: FLNPhase;
  subject: "bangla" | "english" | "math";
  scores: Record<string, number | null>;
  version?: number | undefined;
  updatedAt?: string | undefined;
}

export type AttendanceStatus = "present" | "absent" | "leave";

export interface AttendanceRecord {
  /** `${studentId}_${date}` */
  id: string;
  schoolId?: string | undefined;
  studentId: string;
  classId: number;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  version?: number | undefined;
  updatedAt: string;
}

export type ImportJobStatus = "in_progress" | "completed" | "failed";

export interface ImportJobRecord {
  id: string;
  schoolId: string;
  actorId: string;
  status: ImportJobStatus;
  totalItems: number;
  processedCount: number;
  chunkSize: number;
  nextChunkIndex: number;
  payloadHash: string;
  errorMessage?: string | undefined;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessedOpRecord {
  opId: string;
  schoolId: string;
  actorId: string;
  operation: string;
  payloadHash: string;
  resultJson: string;
  createdAt: string;
  expiresAt: number;
}

export type {
  SyncOutboxStatus,
  SyncEntity,
  SyncOperation,
  SyncOutboxRecord,
  SyncConflictStatus,
  SyncConflictRecord,
} from "../domain/sync";
