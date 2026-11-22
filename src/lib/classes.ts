// Shared class definitions — 1 to 5, with Bengali names
// Used across Roster, ReportCard, MTR, QR, Import, etc.
// Data entry works independently of import: manual entry via ClassRoster modal uses active subjects per class.

export const CLASS_LIST = [1, 2, 3, 4, 5] as const;

export const CLASS_NAMES: Record<number, string> = {
  0: "",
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
