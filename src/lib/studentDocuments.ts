import { computeStudentAttendanceRate } from "./attendance";
import {
  calculateAnnualSummary,
  calculateAverage,
  calculateResult,
  lookupGpaAndGrade,
} from "./calculations";
import { CLASS_NAMES } from "./classes";
import { toBn } from "./numerals";
import { validateLogoDataUrl } from "./sanitization";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../types";

export interface ResolvedDocumentContext {
  readonly schoolName: string;
  readonly schoolLogoUrl: string | undefined;
  readonly headTeacherSignatureUrl: string | undefined;
  readonly schoolSealUrl: string | undefined;
  readonly addressLine: string;
  readonly shortLocation: string;
  readonly eiin: string | undefined;
  readonly establishedYear: string | undefined;
  readonly schoolPhone: string | undefined;
  readonly academicYear: string;
  readonly session: string;
  readonly headTeacherName: string | undefined;
  readonly classTeacherName: string | undefined;
  readonly studentDisplayId: string;
  readonly className: string;
  readonly nextClassName: string;
  readonly religionBn: string;
  readonly genderBn: string;
  readonly fullAddress: string;
  readonly guardianPhone: string;
  readonly attendancePct: number | null;
  readonly presentDays: number;
  readonly totalDays: number;
  readonly academicGrade: string | null;
  readonly academicGpa: number | null;
  readonly academicResult: "Pass" | "Fail" | "Incomplete" | null;
  readonly academicResultBn: string;
}

/**
 * Formats a clean, current `C{classId}_R{roll}` display ID for printable
 * certificates and ID cards (e.g., `C3_R20`, `C4_R21`) instead of raw database
 * UUIDs or stale pre-promotion IDs.
 */
export function formatStudentDisplayId(
  student: Pick<Student, "classId" | "roll">,
): string {
  const cls = Number.isFinite(student.classId) ? student.classId : 0;
  const roll = Number.isFinite(student.roll) ? student.roll : 0;
  return `C${cls}_R${roll}`;
}

const RELIGION_BN: Record<string, string> = {
  Islam: "ইসলাম",
  Hindu: "হিন্দু",
  Christian: "খ্রিস্টান",
  Buddhist: "বৌদ্ধ",
  Other: "অন্যান্য",
};

/**
 * Dynamically resolves all school, student, attendance, and academic metrics
 * for ID Cards, Testimonials (প্রত্যয়ন পত্র), and Transfer Certificates (ছাড়পত্র).
 */
export function resolveStudentDocumentContext({
  student,
  school,
  classes,
  scale,
  attendanceRecords,
}: {
  readonly student: Student;
  readonly school?: School | undefined;
  readonly classes?: readonly ClassConfig[] | undefined;
  readonly scale?: readonly GradingScaleRow[] | undefined;
  readonly attendanceRecords?: readonly AttendanceRecord[] | undefined;
}): ResolvedDocumentContext {
  const schoolName = school?.name?.trim() || "সরকারি প্রাথমিক বিদ্যালয়";
  const schoolLogoUrl = validateLogoDataUrl(school?.logoUrl);
  const headTeacherSignatureUrl = validateLogoDataUrl(
    school?.headTeacherSignatureUrl,
  );
  const schoolSealUrl = validateLogoDataUrl(school?.schoolSealUrl);

  const addressLine = [
    school?.village?.trim() ? `গ্রাম: ${school.village.trim()}` : null,
    school?.postOffice?.trim() ? `ডাকঘর: ${school.postOffice.trim()}` : null,
    school?.upazila?.trim() ? `উপজেলা: ${school.upazila.trim()}` : null,
    school?.district?.trim() ? `জেলা: ${school.district.trim()}` : null,
  ]
    .filter(Boolean)
    .join(" • ");

  const shortLocation =
    [school?.upazila?.trim(), school?.district?.trim()]
      .filter(Boolean)
      .join(", ") || "প্রাথমিক শিক্ষা অধিদপ্তর";

  const currentYear = String(new Date().getFullYear());
  const academicYear = school?.academicYear?.trim() || currentYear;
  const session = school?.session?.trim() || academicYear;

  const matchedClass = classes?.find((c) => c.id === student.classId);
  const className =
    matchedClass?.name?.trim() ||
    CLASS_NAMES[student.classId] ||
    `শ্রেণি ${toBn(student.classId)}`;

  const nextMatchedClass = classes?.find((c) => c.id === student.classId + 1);
  const nextClassName =
    nextMatchedClass?.name?.trim() ||
    CLASS_NAMES[student.classId + 1] ||
    "ষষ্ঠ (মাধ্যমিক স্তর)";

  const studentAttRecords = attendanceRecords?.filter(
    (r) => r.studentId === student.id,
  );
  const att = computeStudentAttendanceRate(student, studentAttRecords);

  let academicGrade: string | null = null;
  let academicGpa: number | null = null;
  let academicResult: "Pass" | "Fail" | "Incomplete" | null = null;

  if (matchedClass && scale && scale.length > 0) {
    const scaleMut = [...scale];
    const annual = calculateAnnualSummary(
      student,
      matchedClass,
      scaleMut,
      school?.termWeights,
    );
    if (
      annual.term1Pct != null ||
      annual.term2Pct != null ||
      annual.term3Pct != null
    ) {
      academicGrade = annual.grade;
      academicGpa = annual.gpa;
      academicResult = annual.result;
    } else {
      const avg = calculateAverage(student, matchedClass, "term1");
      if (avg > 0) {
        const res = calculateResult(student, matchedClass, scaleMut, "term1");
        const { gpa, grade } = lookupGpaAndGrade(avg, scaleMut);
        academicGrade = grade;
        academicGpa = gpa;
        academicResult = res;
      }
    }
  }

  const academicResultBn =
    academicResult === "Pass"
      ? "উত্তীর্ণ"
      : academicResult === "Fail"
        ? "অনুত্তীর্ণ"
        : academicResult === "Incomplete"
          ? "মূল্যায়ন চলমান"
          : "অধ্যয়নরত";

  const addrParts = [student.village?.trim(), student.address?.trim()].filter(
    Boolean,
  );
  const fullAddress =
    addrParts.length > 0 ? Array.from(new Set(addrParts)).join(", ") : "—";

  const guardianPhone =
    (student.guardianPhone || student.phone || "").trim() || "—";

  const religionKey = student.religion?.trim() ?? "";
  const religionBn = RELIGION_BN[religionKey] ?? (religionKey || "—");

  const genderBn =
    student.gender === "male"
      ? "ছাত্র"
      : student.gender === "female"
        ? "ছাত্রী"
        : student.gender === "other"
          ? "অন্যান্য"
          : "শিক্ষার্থী";

  return {
    schoolName,
    schoolLogoUrl,
    headTeacherSignatureUrl,
    schoolSealUrl,
    addressLine,
    shortLocation,
    eiin: school?.eiin?.trim() || undefined,
    establishedYear:
      school?.establishedYear?.trim() ||
      school?.established?.trim() ||
      undefined,
    schoolPhone: school?.phone?.trim() || undefined,
    academicYear,
    session,
    headTeacherName:
      school?.headTeacherName?.trim() ||
      school?.principalName?.trim() ||
      school?.headTeacher?.trim() ||
      undefined,
    classTeacherName: school?.classTeacherName?.trim() || undefined,
    studentDisplayId: formatStudentDisplayId(student),
    className,
    nextClassName,
    religionBn,
    genderBn,
    fullAddress,
    guardianPhone,
    attendancePct: att.pct,
    presentDays: att.presentDays,
    totalDays: att.totalDays,
    academicGrade,
    academicGpa,
    academicResult,
    academicResultBn,
  };
}
