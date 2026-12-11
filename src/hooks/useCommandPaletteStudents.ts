import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";

/**
 * Reactive student list query hook for the global Command Palette search.
 */
export function useCommandPaletteStudents() {
  return useLiveQuery(() => db.students.toArray());
}
