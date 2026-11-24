import { useCallback, useEffect, useState } from "react";
import {
  approveCloudPendingSubmissions,
  listCloudPendingSubmissions,
  rejectCloudPendingSubmissions,
  type CloudPendingSubmission,
  type PendingApproveResult,
} from "../services/pendingReviewService";

export type {
  CloudPendingSubmission,
  PendingApproveResult,
} from "../services/pendingReviewService";

export function useCloudPendingReviews(schoolId?: string | null) {
  const [items, setItems] = useState<CloudPendingSubmission[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listCloudPendingSubmissions(schoolId, "pending");
      setItems(rows);
    } catch {
      // Offline or unconfigured: keep current list quietly
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const approve = useCallback(
    async (ids: readonly string[]): Promise<PendingApproveResult> => {
      const res = await approveCloudPendingSubmissions(ids);
      await refresh();
      return res;
    },
    [refresh],
  );

  const reject = useCallback(
    async (
      ids: readonly string[],
      note = "",
    ): Promise<{ rejected: number }> => {
      const res = await rejectCloudPendingSubmissions(ids, note);
      await refresh();
      return res;
    },
    [refresh],
  );

  return {
    items,
    loading,
    refresh,
    approve,
    reject,
  };
}
