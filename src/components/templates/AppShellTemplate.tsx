import { useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import { useLayoutShellData } from "../../hooks/useLayoutShellData";
import { scheduleCoreRoutePrefetch } from "../../lib/routePrefetch";
import { BottomNav } from "../molecules/BottomNav";
import { AppInstallBanner } from "../organisms/AppInstallBanner";
import { AppSidebar } from "../organisms/AppSidebar";
import { AppTopHeader } from "../organisms/AppTopHeader";
import { BackupWarningBanner } from "../organisms/BackupWarningBanner";
import { MobileNavDrawer } from "../organisms/MobileNavDrawer";
import { SyncStatusModal } from "../organisms/SyncStatusModal";

/**
 * Primary application shell template composing sidebar, top header, bottom nav, drawers, and outlet.
 */
export default function AppShellTemplate() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  const shell = useLayoutShellData();

  useEffect(() => {
    scheduleCoreRoutePrefetch();
  }, []);

  return (
    <div className="min-h-full flex flex-col md:flex-row relative font-body bg-surface print:bg-white text-text-primary print:text-slate-900">
      <a
        id="skip-to-content"
        href="#app-main"
        onClick={(e) => {
          e.preventDefault();
          const main = document.getElementById("app-main");
          if (main) {
            main.focus();
            main.scrollIntoView();
          }
        }}
        className="skip-to-content sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:bg-emerald-800 focus:text-white focus:px-4 focus:py-2.5 focus:rounded-lg focus:shadow-xl focus:ring-4 focus:ring-emerald-400 font-medium text-sm"
      >
        মূল কনটেন্টে যান (Skip to Main Content)
      </a>

      <AppSidebar
        school={shell.school}
        profile={shell.profile}
        storage={shell.storage}
        userMenuOpen={userMenuOpen}
        onToggleUserMenu={() => setUserMenuOpen((v) => !v)}
        onSignOut={() => void shell.handleSignOut()}
        filterNavItems={shell.filterNavItems}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-surface print:bg-white">
        <AppTopHeader
          school={shell.school}
          profile={shell.profile}
          pageTitle={shell.pageTitle}
          contextBadge={shell.contextBadge}
          persistedStorage={shell.storage?.persisted}
          syncStatus={shell.sync.status}
          syncPillLabel={shell.syncPillLabel}
          userMenuOpen={userMenuOpen}
          onToggleUserMenu={() => setUserMenuOpen((v) => !v)}
          onCloseUserMenu={() => setUserMenuOpen(false)}
          onOpenSyncModal={() => setSyncModalOpen(true)}
          onSignOut={() => void shell.handleSignOut()}
        />

        <main
          id="app-main"
          tabIndex={-1}
          className="app-main flex-1 w-full mx-auto p-4 md:p-6 lg:p-8 max-w-6xl pb-24 md:pb-0 focus:outline-none bg-surface print:bg-white"
        >
          {shell.backupFreshness.needsBackup && !shell.bannerDismissed && (
            <BackupWarningBanner
              message={shell.backupFreshness.message}
              onBackupNow={() => void shell.backupNow()}
              onDismiss={shell.dismissBackupBanner}
            />
          )}
          <Outlet />
        </main>

        <footer className="hidden md:block border-t border-border bg-transparent text-text-secondary py-4 no-print">
          <div className="max-w-6xl mx-auto px-8 flex items-center justify-between text-xs font-medium">
            <span>© {new Date().getFullYear()} bdgps • নিরাপদ ও অফলাইন</span>
            <span className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-emerald-600 dark:bg-emerald-400 rounded-full animate-pulse" />
              অফলাইন রেডি
            </span>
          </div>
        </footer>
      </div>

      <BottomNav
        onMoreClick={() => setSheetOpen(true)}
        isMoreOpen={sheetOpen}
      />

      <AppInstallBanner />

      <MobileNavDrawer
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filterNavItems={shell.filterNavItems}
      />

      <SyncStatusModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        status={shell.sync.status}
        canSyncPush={shell.sync.canSyncPush}
        counts={shell.sync.counts}
        runtime={shell.sync.runtime}
        deadItems={shell.sync.deadItems}
        conflicts={shell.sync.conflicts}
        onRetrySync={shell.sync.retryNow}
        onBackfillLocal={shell.sync.backfillLocalToCloud}
        onReplayDead={shell.sync.replayDead}
        onExportDeadJson={shell.sync.exportDeadJson}
        onResolveConflict={shell.sync.resolveConflict}
      />
    </div>
  );
}
