import { lazy, Suspense, useEffect, useState } from "react";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import { OfflineStatusBanner } from "./OfflineStatusBanner";

const SyncStatusModal = lazy(() =>
  import("./SyncStatusModal").then((m) => ({
    default: m.SyncStatusModal,
  })),
);

/**
 * Lazy-loaded global offline/sync status banner and detail modal host.
 * Kept out of the critical initial route bundle so syncService & outbox
 * machinery download asynchronously after first paint.
 */
export default function SyncedOfflineBanner() {
  const sync = useSyncStatus({ startWorker: true });
  const [modalOpen, setModalOpen] = useState(false);
  const rawPending = sync.counts.pending + sync.counts.inflight;
  // Local-first hysteresis: fast Supabase live pushes (80-400ms) never flash a
  // yellow pending banner. Only surface pending telemetry if un-drained >= 2.5s.
  const [stalledPendingCount, setStalledPendingCount] = useState(0);

  useEffect(() => {
    if (rawPending === 0) {
      setStalledPendingCount(0);
      return;
    }
    const timer = setTimeout(() => {
      setStalledPendingCount(rawPending);
    }, 2500);
    return () => clearTimeout(timer);
  }, [rawPending]);

  return (
    <>
      <div className="fixed top-2 inset-x-0 z-50 pointer-events-none flex justify-center px-3 no-print">
        <div className="pointer-events-auto w-full max-w-2xl rounded-xl overflow-hidden shadow-lg empty:hidden">
          <OfflineStatusBanner
            syncConfigured={sync.runtime.configured}
            pendingOutboxCount={stalledPendingCount}
            failedOutboxCount={sync.counts.failed}
            deadLetterCount={sync.counts.dead}
            conflictCount={sync.conflicts.length}
            errorMessage={sync.runtime.lastSyncError}
            onRetrySync={() => {
              void sync.retryNow();
            }}
            onInspectDetails={() => setModalOpen(true)}
          />
        </div>
      </div>
      {modalOpen && (
        <Suspense fallback={null}>
          <SyncStatusModal
            isOpen={modalOpen}
            onClose={() => setModalOpen(false)}
            status={sync.status}
            canSyncPush={sync.canSyncPush}
            counts={sync.counts}
            runtime={sync.runtime}
            deadItems={sync.deadItems}
            conflicts={sync.conflicts}
            onRetrySync={sync.retryNow}
            onBackfillLocal={sync.backfillLocalToCloud}
            onReplayDead={sync.replayDead}
            onExportDeadJson={sync.exportDeadJson}
            onResolveConflict={sync.resolveConflict}
          />
        </Suspense>
      )}
    </>
  );
}
