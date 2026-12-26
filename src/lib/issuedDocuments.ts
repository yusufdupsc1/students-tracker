import { STORAGE_KEYS, safeGetJson, safeSetJson } from "./safeStorage";

export type IssuedDocumentType = "testimonial" | "tc";

export interface IssuedDocumentRecord {
  readonly id: string;
  readonly type: IssuedDocumentType;
  readonly serialNo: string;
  readonly studentId: string;
  readonly studentName: string;
  readonly classId: number;
  readonly className: string;
  readonly roll: number;
  readonly issueDate: string;
  readonly summary: string;
  readonly issuedAt: string;
}

const MAX_REGISTER_RECORDS = 500;

/**
 * Loads all persisted Testimonial & Transfer Certificate issue records (newest first).
 */
export function loadIssuedDocuments(): IssuedDocumentRecord[] {
  const raw = safeGetJson<unknown>(STORAGE_KEYS.ISSUED_DOCUMENTS, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (r): r is IssuedDocumentRecord =>
      r !== null &&
      typeof r === "object" &&
      typeof (r as IssuedDocumentRecord).id === "string" &&
      typeof (r as IssuedDocumentRecord).serialNo === "string" &&
      ((r as IssuedDocumentRecord).type === "testimonial" ||
        (r as IssuedDocumentRecord).type === "tc"),
  );
}

/**
 * Generates the next sequential serial number for a Testimonial or TC in the given year,
 * avoiding collisions with previously issued register records.
 */
export function getNextDocumentSerial(
  type: IssuedDocumentType,
  academicYear: string,
  classId: number,
  roll: number,
): string {
  const existing = loadIssuedDocuments().filter((r) => r.type === type);
  const prefix =
    type === "testimonial" ? `প্রত্যয়ন/${academicYear}/` : `TC-${academicYear}-`;
  const existingSet = new Set(existing.map((r) => r.serialNo));

  const preferred = `${prefix}${classId}${String(roll).padStart(2, "0")}`;
  if (!existingSet.has(preferred)) return preferred;

  let seq = existing.length + 1;
  while (existingSet.has(`${prefix}${String(seq).padStart(3, "0")}`)) {
    seq += 1;
  }
  return `${prefix}${String(seq).padStart(3, "0")}`;
}

/**
 * Saves or updates an issued document entry in the persistent ATEO-ready Issue Register.
 */
export function recordIssuedDocument(
  entry: Omit<IssuedDocumentRecord, "id" | "issuedAt">,
): IssuedDocumentRecord {
  const records = loadIssuedDocuments();
  const existingIdx = records.findIndex(
    (r) => r.type === entry.type && r.serialNo === entry.serialNo,
  );
  const record: IssuedDocumentRecord = {
    ...entry,
    id:
      existingIdx >= 0
        ? records[existingIdx]!.id
        : `${entry.type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    issuedAt: new Date().toISOString(),
  };

  const next =
    existingIdx >= 0
      ? [
          record,
          ...records.slice(0, existingIdx),
          ...records.slice(existingIdx + 1),
        ]
      : [record, ...records];

  safeSetJson(
    STORAGE_KEYS.ISSUED_DOCUMENTS,
    next.slice(0, MAX_REGISTER_RECORDS),
  );
  return record;
}

/**
 * Deletes a single entry from the Official Issue Register.
 */
export function deleteIssuedDocument(id: string): IssuedDocumentRecord[] {
  const next = loadIssuedDocuments().filter((r) => r.id !== id);
  safeSetJson(STORAGE_KEYS.ISSUED_DOCUMENTS, next);
  return next;
}
