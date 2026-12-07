import { assertCan, type Actor } from "../auth/policy";
import { appendAuditEntry } from "../repositories/auditRepo";
import { runLoggedServiceCall } from "./serviceLogger";

export async function authorizeExportAction(
  actor: Actor | null | undefined,
  resourceType: "report_card" | "qr_ids" | "student",
  opts?: {
    classId?: number;
    resourceId?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  return runLoggedServiceCall({
    actor,
    operation: "authorizeExportAction",
    meta: {
      entity: resourceType,
      classId: opts?.classId,
      resourceId: opts?.resourceId,
    },
    fn: async () => {
      assertCan(actor, "export", {
        type: resourceType,
        schoolId: actor?.scope.schoolId,
        classId: opts?.classId,
        resourceId: opts?.resourceId,
      });

      if (!actor) return;
      await appendAuditEntry({
        actor,
        action: "export",
        resourceType,
        resourceId: opts?.resourceId,
        classId: opts?.classId,
        before: null,
        after: opts?.metadata ?? { exported: true },
      });
    },
  });
}
