/**
 * Shared class definitions — primary school, classes 1–5.
 * Used across Roster, ReportCard, MTR, QR, Import, and the command palette.
 */

export const CLASS_LIST = [1, 2, 3, 4, 5] as const

export type ClassId = (typeof CLASS_LIST)[number]

/** Maximum supported class id (primary school). */
export const MAX_CLASS_ID: number = CLASS_LIST[CLASS_LIST.length - 1]

/** Display names, keyed by class id (students store classId as a number). */
export const CLASS_NAMES: Record<number, string> = {
  1: 'প্রথম',
  2: 'দ্বিতীয়',
  3: 'তৃতীয়',
  4: 'চতুর্থ',
  5: 'পঞ্চম'
}

/** Display name for a class id; falls back gracefully for unexpected ids. */
export function className(id: number): string {
  return CLASS_NAMES[id] ?? `ক্লাস ${id}`
}
