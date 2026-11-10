import { getStudentTermMarks } from "./calculations";
import type { Student, TermKey } from "../types";

export type FormState = {
  id: string | null;
  version?: number | undefined;
  classId: number;
  roll: string;
  name: string;
  guardian: string;
  village: string;
  attendance: string;
  section: string;
  group: string;
  gender: string;
  dob: string;
  phone: string;
  bloodGroup: string;
  religion: string;
  address: string;
  specialNeeds: boolean;
  photoUrl: string;
  marks: Record<string, string>;
};

export function emptyForm(
  classId: number,
  active: { name: string }[],
): FormState {
  const marks: Record<string, string> = {};
  for (const s of active) marks[s.name] = "";
  return {
    id: null,
    classId,
    roll: "",
    name: "",
    guardian: "",
    village: "",
    attendance: "",
    section: "",
    group: "",
    gender: "",
    dob: "",
    phone: "",
    bloodGroup: "",
    religion: "",
    address: "",
    specialNeeds: false,
    photoUrl: "",
    marks,
  };
}

export function studentToForm(
  s: Student,
  active: { name: string }[],
  term?: TermKey,
): FormState {
  const termMarks = getStudentTermMarks(s, term);
  const marks: Record<string, string> = {};
  for (const sub of active) {
    const m = termMarks[sub.name];
    marks[sub.name] = m == null ? "" : String(m);
  }
  return {
    id: s.id,
    version: s.version,
    classId: s.classId,
    roll: String(s.roll),
    name: s.name,
    guardian: s.guardian ?? "",
    village: s.village ?? "",
    attendance: s.attendance != null ? String(s.attendance) : "",
    section: s.section ?? "",
    group: s.group ?? "",
    gender: s.gender ?? "",
    dob: s.dob ?? "",
    phone: s.phone ?? "",
    bloodGroup: s.bloodGroup ?? "",
    religion: s.religion ?? "",
    address: s.address ?? "",
    specialNeeds: Boolean(s.specialNeeds),
    photoUrl: s.photoUrl ?? "",
    marks,
  };
}
