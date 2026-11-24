import { useCallback, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type { Actor } from "../auth/policy";
import type { SyncConflictRecord, SyncOutboxRecord } from "../domain";
import type { OutboxCounts } from "../repositories/outboxRepo";
import {
  canActorPushSync,
  defaultSyncCoordinator,
  type SyncBackfillResult,
  type SyncDrainSummary,
  type SyncRuntimeState,
} from "../services/syncService";
import { useOptionalVerifiedActor } from "./useVerifiedActor";

export type { OutboxCounts } from "../repositories/outboxRepo";
export type {
  SyncDrainSummary,
  SyncRuntimeState,
} from "../services/syncService";

export type SyncUiStatus = "synced" | "pending" | "offline" | "error";

export interface UseSyncStatusOptions {
  readonly actor?: Actor | null;
  readonly coordinator?: typeof defaultSyncCoordinator;
  readonly startWorker?: boolean;
  readonly workerIntervalMs?: number;
}

export interface UseSyncStatusResult {
  readonly status: SyncUiStatus;
  readonly canSyncPush: boolean;
  readonly counts: OutboxCounts;
  readonly runtime: SyncRuntimeState;
  readonly outboxItems: readonly SyncOutboxRecord[];
  readonly deadItems: readonly SyncOutboxRecord[];
  readonly conflicts: readonly SyncConflictRecord[];
  readonly retryNow: () => Promise<SyncDrainSummary | null>;
  readonly syncSelected: (
    opIds: readonly string[],
  ) => Promise<SyncDrainSummary | null>;
  readonly discardSelected: (opIds: readonly string[]) => Promise<number>;
  readonly backfillLocalToCloud: () => Promise<SyncBackfillResult | null>;
  readonly replayDead: (
    opId: string,
    patchedPayload?: Record<string, unknown>,
  ) => Promise<SyncOutboxRecord | null>;
  readonly resolveConflict: (
    conflictId: string,
    choice: "local" | "remote",
  ) => Promise<void>;
  readonly exportDeadJson: () => Promise<string | null>;
}

const EMPTY_COUNTS: OutboxCounts = {
  pending: 0,
  inflight: 0,
  failed: 0,
  dead: 0,
  unresolvedConflicts: 0,
};

/**
 * Computes top-level UI sync badge state strictly from online connectivity,
 * circuit breaker state, dead-letter/failed/conflict items, and pending outbox count.
 */
export function deriveSyncUiStatus(params: {
  online: boolean;
  counts: OutboxCounts;
  conflictCount: number;
  circuitState: SyncRuntimeState["circuit"]["state"];
}): SyncUiStatus {
  if (!params.online) return "offline";
  if (
    params.counts.dead > 0 ||
    params.counts.failed > 0 ||
    params.conflictCount > 0 ||
    params.circuitState === "open"
  ) {
    return "error";
  }
  if (params.counts.pending + params.counts.inflight > 0) {
    return "pending";
  }
  return "synced";
}

export function useSyncStatus(
  opts?: UseSyncStatusOptions,
): UseSyncStatusResult {
  const coordinator = opts?.coordinator ?? defaultSyncCoordinator;
  const rawActor = useOptionalVerifiedActor(opts?.actor);
  const isCentralAdminScope = rawActor?.scope.schoolId === "__central__";
  const actor = isCentralAdminScope ? null : rawActor;
  const canSyncPush = canActorPushSync(actor);
  const [runtime, setRuntime] = useState<SyncRuntimeState>(() =>
    coordinator.getState(),
  );

  useEffect(() => {
    setRuntime(coordinator.getState());
    const unsub = coordinator.subscribe(() => {
      setRuntime(coordinator.getState());
    });
    const onNetChange = () => setRuntime(coordinator.getState());
    window.addEventListener("online", onNetChange);
    window.addEventListener("offline", onNetChange);
    return () => {
      unsub();
      window.removeEventListener("online", onNetChange);
      window.removeEventListener("offline", onNetChange);
    };
  }, [coordinator]);

  useEffect(() => {
    if (!opts?.startWorker || !actor) return;
    return coordinator.startWorker(actor, opts.workerIntervalMs);
  }, [actor, coordinator, opts?.startWorker, opts?.workerIntervalMs]);

  const queried = useLiveQuery(async () => {
    if (!actor) {
      return {
        counts: EMPTY_COUNTS,
        outboxItems: [] as SyncOutboxRecord[],
        conflicts: [] as SyncConflictRecord[],
      };
    }
    const [counts, outboxItems, conflicts] = await Promise.all([
      coordinator.getCounts(actor),
      coordinator.listOutbox(actor),
      coordinator.listConflicts(actor),
    ]);
    return { counts, outboxItems, conflicts };
  }, [actor, coordinator]);

  const counts = queried?.counts ?? EMPTY_COUNTS;
  const outboxItems = queried?.outboxItems ?? [];
  const deadItems = outboxItems.filter((item) => item.status === "dead");
  const conflicts = queried?.conflicts ?? [];

  const status = deriveSyncUiStatus({
    online: runtime.online,
    counts,
    conflictCount: conflicts.length,
    circuitState: runtime.circuit.state,
  });

  const retryNow = useCallback(async () => {
    if (!actor || !canSyncPush) return null;
    return coordinator.drainOnce(actor, {
      ignoreBackoff: true,
      forceProbe: true,
      replayDead: true,
    });
  }, [actor, canSyncPush, coordinator]);

  const syncSelected = useCallback(
    async (opIds: readonly string[]) => {
      if (!actor || !canSyncPush || opIds.length === 0) return null;
      return coordinator.syncSelectedItems(actor, opIds);
    },
    [actor, canSyncPush, coordinator],
  );

  const discardSelected = useCallback(
    async (opIds: readonly string[]) => {
      if (!actor || !canSyncPush || opIds.length === 0) return 0;
      return coordinator.discardOutboxItems(actor, opIds);
    },
    [actor, canSyncPush, coordinator],
  );

  const backfillLocalToCloud = useCallback(async () => {
    if (!actor || !canSyncPush) return null;
    return coordinator.backfillLocalToCloud(actor);
  }, [actor, canSyncPush, coordinator]);

  const replayDead = useCallback(
    async (opId: string, patchedPayload?: Record<string, unknown>) => {
      if (!actor || !canSyncPush) return null;
      const replayed = await coordinator.replayDeadItem(
        actor,
        opId,
        patchedPayload,
      );
      if (replayed && coordinator.getState().online) {
        void coordinator.drainOnce(actor);
      }
      return replayed;
    },
    [actor, canSyncPush, coordinator],
  );

  const resolveConflict = useCallback(
    async (conflictId: string, choice: "local" | "remote") => {
      if (!actor) return;
      await coordinator.resolveConflict(actor, conflictId, choice);
      if (choice === "local" && canSyncPush && coordinator.getState().online) {
        void coordinator.drainOnce(actor);
      }
    },
    [actor, canSyncPush, coordinator],
  );

  const exportDeadJson = useCallback(async () => {
    if (!actor) return null;
    return coordinator.exportDeadLetterJson(actor);
  }, [actor, coordinator]);

  return {
    status,
    canSyncPush,
    counts,
    runtime,
    outboxItems,
    deadItems,
    conflicts,
    retryNow,
    syncSelected,
    discardSelected,
    backfillLocalToCloud,
    replayDead,
    resolveConflict,
    exportDeadJson,
  };
}
