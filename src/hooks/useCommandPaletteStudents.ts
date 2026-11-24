import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";

/**
 * Reactive student list query hook for the global Command Palette search,
 * strictly isolated to the signed-in user's active schoolId.
 */
export function useCommandPaletteStudents() {
  const { actor } = useAuth();
  const activeSchoolId = actor?.scope.schoolId ?? "school";
  return useLiveQuery(
    () =>
      db.students
        .filter((s) => (s.schoolId ?? "school") === activeSchoolId)
        .toArray(),
    [activeSchoolId],
  );
}
