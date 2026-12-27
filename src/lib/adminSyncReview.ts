import type { Role } from "../auth/policy";
import type { SyncEntity, SyncOutboxRecord } from "../domain";
import { toBn } from "./numerals";

export const ENTITY_LABEL_BN: Record<SyncEntity, string> = {
  student: "শিক্ষার্থী",
  marks: "নম্বর",
  attendance: "উপস্থিতি",
  fln: "FLN মূল্যায়ন",
  mtr: "MTR দক্ষতা",
  school: "বিদ্যালয়",
  grading_scale: "গ্রেডিং",
  classes: "শ্রেণি",
  user: "ব্যবহারকারী",
  batch_import: "বাল্ক ইমপোর্ট",
};

export const ROLE_LABEL_BN: Record<Role, string> = {
  admin: "অ্যাডমিন",
  head_teacher: "প্রধান শিক্ষক",
  teacher: "শিক্ষক",
  viewer: "দর্শক",
};

const FIELD_LABEL_BN: Record<string, string> = {
  name: "নাম",
  roll: "রোল",
  classId: "শ্রেণি",
  guardian: "অভিভাবক",
  fatherName: "পিতার নাম",
  motherName: "মাতার নাম",
  phone: "ফোন",
  village: "গ্রাম",
  attendance: "উপস্থিতি (%)",
  status: "অবস্থা",
  date: "তারিখ",
  marks: "নম্বর",
  termMarks: "প্রান্তিক নম্বর",
  phase: "ধাপ",
  subject: "বিষয়",
  scores: "স্কোর",
  banglaReading: "বাংলা পঠন",
  banglaWriting: "বাংলা লিখন",
  englishReading: "ইংরেজি পঠন",
  englishWriting: "ইংরেজি লিখন",
  mathFourRules: "গণিত চার নিয়ম",
  headTeacherName: "প্রধান শিক্ষক",
  academicYear: "শিক্ষাবর্ষ",
};

const ATTENDANCE_STATUS_BN: Record<string, string> = {
  present: "উপস্থিত",
  absent: "অনুপস্থিত",
  leave: "ছুটি",
};

const IGNORED_DIFF_KEYS = new Set([
  "id",
  "schoolId",
  "updatedAt",
  "createdAt",
  "version",
  "deletedAt",
]);

function formatValueBn(val: unknown): string {
  if (val === undefined || val === null || val === "") return "—";
  if (typeof val === "boolean") return val ? "হ্যাঁ" : "না";
  if (typeof val === "number") return toBn(val);
  if (typeof val === "string") {
    return ATTENDANCE_STATUS_BN[val] ?? toBn(val);
  }
  if (typeof val === "object") {
    const entries = Object.entries(val as Record<string, unknown>).slice(0, 6);
    if (entries.length === 0) return "—";
    return entries
      .map(([k, v]) => `${k}: ${typeof v === "object" ? "…" : toBn(String(v))}`)
      .join(", ");
  }
  return String(val);
}

export function summarizeOutboxItem(
  item: SyncOutboxRecord,
  classMap: Map<number, string>,
): string {
  const p = item.payload;
  const clsName =
    item.classId !== undefined
      ? (classMap.get(item.classId) ?? `শ্রেণি ${toBn(item.classId)}`)
      : typeof p.classId === "number"
        ? (classMap.get(p.classId) ?? `শ্রেণি ${toBn(p.classId)}`)
        : "";

  if (item.entity === "student" || item.entity === "marks") {
    const name = typeof p.name === "string" && p.name ? p.name : item.entityId;
    const roll = typeof p.roll === "number" ? `রোল ${toBn(p.roll)}` : "";
    return [name, roll, clsName].filter(Boolean).join(" • ");
  }
  if (item.entity === "attendance") {
    const date = typeof p.date === "string" ? toBn(p.date) : "";
    const st =
      typeof p.status === "string"
        ? (ATTENDANCE_STATUS_BN[p.status] ?? p.status)
        : "";
    return [clsName || "হাজিরা", date, st].filter(Boolean).join(" • ");
  }
  if (item.entity === "fln") {
    const phase = typeof p.phase === "string" ? p.phase : "";
    const subject = typeof p.subject === "string" ? p.subject : "";
    const roll = typeof p.roll === "number" ? `রোল ${toBn(p.roll)}` : "";
    return [clsName, roll, subject, phase].filter(Boolean).join(" • ");
  }
  if (item.entity === "mtr") {
    const phase = typeof p.phase === "string" ? p.phase : "";
    const roll = typeof p.roll === "number" ? `রোল ${toBn(p.roll)}` : "";
    return [clsName, roll, phase].filter(Boolean).join(" • ");
  }
  if (item.entity === "school") {
    return typeof p.name === "string" && p.name ? p.name : "বিদ্যালয়ের তথ্য";
  }
  return item.entityId;
}

export interface FieldDiffRow {
  readonly key: string;
  readonly label: string;
  readonly before: string;
  readonly after: string;
  readonly changed: boolean;
}

export function buildDiffRows(item: SyncOutboxRecord): FieldDiffRow[] {
  const beforeObj = item.baseSnapshot ?? {};
  const afterObj = item.payload ?? {};
  const keys = Array.from(
    new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]),
  ).filter((k) => !IGNORED_DIFF_KEYS.has(k));

  const rows: FieldDiffRow[] = [];
  for (const k of keys) {
    const bStr = formatValueBn(beforeObj[k]);
    const aStr = formatValueBn(afterObj[k]);
    const changed =
      JSON.stringify(beforeObj[k]) !== JSON.stringify(afterObj[k]);
    if (changed || Object.keys(beforeObj).length === 0) {
      rows.push({
        key: k,
        label: FIELD_LABEL_BN[k] ?? k,
        before: bStr,
        after: aStr,
        changed,
      });
    }
  }
  return rows.slice(0, 14);
}
