// Domain types — Bejkhonda School Management (1-5)

export type Role = "admin" | "head_teacher" | "teacher" | "viewer";

export interface LocalProfile {
  id: string;
  email: string;
  full_name: string;
  fullName?: string;
  role: Role;
  approved?: boolean;
  assignedClassIds?: number[] | "all";
  school_id: string;
  schoolId?: string;
  school: School;
  created_at: string;
  createdAt?: string;
  updated_at: string;
  updatedAt?: string;
  phone?: string;
  avatarUrl?: string;
}

/** Lightweight auth user returned by useAuth() — id + email only. */
export interface LocalAuthUser {
  id: string;
  email: string;
  lastAuth?: string; // set at login, used for session expiry
}

export interface GradingScaleRow {
  schoolId?: string;
  minPercent: number;
  gpa: number;
  grade: string;
  /** Banding remark for the grade (e.g. A+ -> "অসাধারণ"). Part of the scale = single source. */
  remark: string;
  version?: number;
  updatedAt?: string;
}

export interface SubjectSlot {
  id: string;
  name: string;
  /** 0 means the slot is INACTIVE for this class. A non-zero value makes it active. */
  fullMarks: number;
}

export interface ClassConfig {
  schoolId?: string;
  /** 1..5 */
  id: number;
  /** Bengali class name, e.g. প্রথম / অপরিচিত / Custom */
  name: string;
  /** Up to 12 subject slots. A slot is active only if fullMarks > 0. */
  subjects: SubjectSlot[];
  /** Optional section/group info */
  sections?: string[]; // e.g. ["ক", "খ", "গ"]
  version?: number;
  updatedAt?: string;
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
  academicYear?: string; // e.g. "2025"
  session?: string; // e.g. "2025-2026"
  phone?: string;
  email?: string;
  principalName?: string;
  eiin?: string; // EIIN for secondary
  establishedYear?: string;
  logoUrl?: string; // compressed DataURL for school crest/logo (strict size cap)
  examTerms?: string[]; // e.g. ["প্রান্তিক-১", "প্রান্তিক-২", "বার্ষিক"]
  sections?: string[]; // e.g. ["ক", "খ"]
  groups?: string[]; // e.g. ["Science", "Arts", "Commerce"] (form parity only, inactive for 1-5)
  termWeights?: { term1: number; term2: number; term3: number };
  atRiskCutoff?: number; // default 40
  onTrackCutoff?: number; // default 70
  classTeacherName?: string; // ক্লাস শিক্ষকের নাম (for print signature)
  headTeacherName?: string; // প্রধান শিক্ষকের নাম (for print signature)
  headTeacher?: string; // alias for form parity
  established?: string; // alias for form parity
  version?: number;
  updatedAt?: string;
}

export type TermKey = "term1" | "term2" | "term3";

export interface Student {
  schoolId?: string;
  /** `${classId}_${roll}` — stable composite id. */
  id: string;
  classId: number; // 1..5
  /** Unique within the class. */
  roll: number;
  name: string;
  guardian?: string;
  village?: string;
  /** Attendance percentage. */
  attendance?: number;
  /** Subject name -> obtained mark. `null` means NOT YET ENTERED (blank, not zero). Defaults to term1. */
  marks: Record<string, number | null>;
  /** Multi-term mark dictionary for Term 1, Term 2, and Term 3. */
  termMarks?: {
    term1?: Record<string, number | null>;
    term2?: Record<string, number | null>;
    term3?: Record<string, number | null>;
  };
  // New fields aligning with school goal
  section?: string; // ক/খ/গ
  group?: string; // Science/Arts/Commerce (kept for form parity, inactive for 1-5)
  gender?: "male" | "female" | "other";
  dob?: string; // YYYY-MM-DD
  phone?: string;
  guardianPhone?: string; // guardian's WhatsApp/SMS number
  email?: string;
  bloodGroup?: string; // A+, B+ etc.
  religion?: string;
  address?: string;
  admissionDate?: string;
  previousSchool?: string;
  version?: number;
  updatedAt?: string;
}

export type MTRSkillStatus = "yes" | "no" | "unassessed";

export interface MTRRecord {
  schoolId?: string;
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
  phase?: "baseline" | "midline" | "endline";
  version?: number;
  updatedAt?: string;
}

export type FLNPhase = "baseline" | "midline" | "endline";

export interface FLNPhaseRecord {
  /** `${classId}_${roll}_${phase}_${subject}` */
  id: string;
  schoolId?: string;
  studentId: string;
  classId: number;
  roll: number;
  phase: FLNPhase;
  subject: "bangla" | "english" | "math";
  scores: Record<string, number | null>;
  version?: number;
  updatedAt?: string;
}

export type AttendanceStatus = "present" | "absent" | "leave";

export interface AttendanceRecord {
  /** `${studentId}_${date}` */
  id: string;
  schoolId?: string;
  studentId: string;
  classId: number;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  version?: number;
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
  errorMessage?: string;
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
