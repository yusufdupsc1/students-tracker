import type { SubjectSlot } from "../types";

// Shared class definitions — classes 1 to 5 (primary school)
// Used across Roster, ReportCard, MTR, QR, Import, etc.
// Data entry works independently of import: manual entry via ClassRoster modal uses active subjects per class.

export const CLASS_LIST = [1, 2, 3, 4, 5] as const;

export const CLASS_NAMES: Record<number, string> = {
  1: "প্রথম",
  2: "দ্বিতীয়",
  3: "তৃতীয়",
  4: "চতুর্থ",
  5: "পঞ্চম",
};

export type ClassId = (typeof CLASS_LIST)[number];

// Helper to get display name
export function className(id: number): string {
  return CLASS_NAMES[id] ?? `ক্লাস ${id}`;
}

function asciiSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Generates a non-empty, per-class unique subject ID.
 * Bengali/non-Latin names produce an empty ASCII slug, so they fall back to
 * `subj-<1-based index>`, with numeric suffixing if a collision occurs.
 */
export function makeSubjectId(
  name: string,
  index: number,
  usedIds?: Set<string>,
): string {
  const base = asciiSlug(name) || `subj-${index + 1}`;
  if (!usedIds) return base;
  let candidate = base;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

/**
 * Backfills empty or duplicate subject IDs within a single class without altering
 * valid unique IDs or subject names.
 */
export function normalizeClassSubjects(subjects: SubjectSlot[]): {
  subjects: SubjectSlot[];
  changed: boolean;
} {
  const usedIds = new Set<string>();
  let changed = false;

  const normalized = subjects.map((subj, idx) => {
    const rawId = typeof subj.id === "string" ? subj.id.trim() : "";
    if (rawId !== "" && !usedIds.has(rawId)) {
      usedIds.add(rawId);
      if (rawId !== subj.id) {
        changed = true;
        return { ...subj, id: rawId };
      }
      return subj;
    }

    const nextId = makeSubjectId(subj.name || "", idx, usedIds);
    changed = true;
    return { ...subj, id: nextId };
  });

  return { subjects: normalized, changed };
}
