import { resolveSchoolDisplayName } from "../../lib/schoolDefaults";
import { Link, NavLink } from "react-router-dom";
import type { SyncUiStatus } from "../../hooks/useSyncStatus";
import type { LocalProfile, School } from "../../types";
import { AppLogoMark, CalendarIcon } from "../atoms";
import { DarkModeToggle } from "../molecules/DarkModeToggle";
import { CommandPalette } from "./CommandPalette";

export interface AppTopHeaderProps {
  readonly school: School | undefined;
  readonly profile: LocalProfile | null;
  readonly pageTitle: string;
  readonly contextBadge: string;
  readonly persistedStorage: boolean | undefined;
  readonly syncStatus: SyncUiStatus;
  readonly syncPillLabel: string;
  readonly userMenuOpen: boolean;
  readonly onToggleUserMenu: () => void;
  readonly onCloseUserMenu: () => void;
  readonly onOpenSyncModal: () => void;
  readonly onSignOut: () => void;
}

const PILL_STYLE: Record<SyncUiStatus, string> = {
  offline: "bg-warning-subtle text-warning border-warning/40",
  error: "bg-danger-subtle text-danger border-danger/40",
  pending: "bg-info-subtle text-info border-info/40",
  synced: "bg-success-subtle text-success border-success/40",
};

const DOT_STYLE: Record<SyncUiStatus, string> = {
  offline: "bg-amber-600",
  error: "bg-rose-600 animate-pulse",
  pending: "bg-sky-600 animate-pulse",
  synced: "bg-emerald-600",
};

/**
 * Responsive mobile + desktop shell header organism with breadcrumbs, sync pill, and CommandPalette.
 */
export function AppTopHeader({
  school,
  profile,
  pageTitle,
  contextBadge,
  persistedStorage,
  syncStatus,
  syncPillLabel,
  userMenuOpen,
  onToggleUserMenu,
  onCloseUserMenu,
  onOpenSyncModal,
  onSignOut,
}: AppTopHeaderProps) {
  const pillStyle = PILL_STYLE[syncStatus];
  const dotStyle = DOT_STYLE[syncStatus];

  return (
    <>
      <header className="app-topbar md:hidden sticky top-0 z-30 bg-surface border-b border-border px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shadow-2xs no-print">
        <Link
          to="/app"
          aria-label="হোম ড্যাশবোর্ডে ফিরে যান"
          className="flex items-center gap-2 min-w-0 flex-1 rounded-xl hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-bd-green-700/50 transition-opacity"
        >
          <AppLogoMark size={32} />
          <div className="min-w-0">
            <h1 className="font-heading font-bold text-text-primary truncate text-sm leading-tight">
              {resolveSchoolDisplayName(school?.name, "short")}
            </h1>
            <p className="text-xs font-semibold text-accent truncate">
              {pageTitle}
              {contextBadge ? ` • ${contextBadge}` : ""}
            </p>
          </div>
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <NavLink
            to="/app/attendance"
            aria-label="দৈনিক উপস্থিতি নিন"
            className={({ isActive }) =>
              `inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1.5 min-w-[44px] min-h-[44px] rounded-xl text-xs font-semibold border transition-colors shrink-0 ${
                isActive
                  ? "bg-bd-green-800 text-white border-bd-green-800"
                  : "bg-accent-subtle text-accent border-accent/30 hover:bg-bg-secondary"
              }`
            }
          >
            <CalendarIcon className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">উপস্থিতি</span>
          </NavLink>
          <div
            className={`hidden sm:block w-2.5 h-2.5 rounded-full shrink-0 ${persistedStorage ? "bg-emerald-600" : "bg-amber-600"}`}
            title={
              persistedStorage ? "স্থায়ী স্টোরেজ সক্রিয়" : "স্টোরেজ সক্রিয় হচ্ছে"
            }
          />
          <button
            type="button"
            onClick={onOpenSyncModal}
            aria-label={`সিঙ্ক অবস্থা: ${syncPillLabel}`}
            className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 min-h-[44px] min-w-[84px] max-w-[128px] sm:min-w-[116px] sm:max-w-none rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 tabular-nums ${pillStyle}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotStyle}`} />
            <span className="truncate">{syncPillLabel}</span>
          </button>
          <button
            type="button"
            onClick={onToggleUserMenu}
            aria-label="ব্যবহারকারী মেনু"
            aria-expanded={userMenuOpen}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-gray-900 dark:bg-slate-800 border border-border text-white flex items-center justify-center text-sm font-bold shadow-xs shrink-0"
          >
            {profile?.full_name?.[0] || "অ"}
          </button>
        </div>
      </header>

      {userMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40" onClick={onCloseUserMenu}>
          <div
            className="absolute top-14 right-4 w-64 bg-surface rounded-2xl shadow-xl border border-border p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-2 border-b border-border-hairline">
              <p className="text-sm font-medium text-text-primary">
                {profile?.full_name}
              </p>
              <p className="text-xs text-text-secondary truncate">
                {profile?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[44px] text-left px-3 py-2.5 rounded-xl text-sm text-danger hover:bg-danger-subtle mt-1 font-medium"
            >
              লগআউট
            </button>
          </div>
        </div>
      )}

      <div className="hidden md:flex items-center justify-between gap-3 px-6 lg:px-8 py-3.5 border-b border-border bg-white/90 dark:bg-slate-950/90 backdrop-blur-md no-print">
        <div className="flex items-center gap-2 text-sm text-text-secondary">
          <span className="font-medium">অ্যাপ</span>
          <span className="text-text-tertiary">/</span>
          <span className="font-heading font-semibold text-text-primary">
            {pageTitle}
          </span>
          {contextBadge && (
            <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-subtle border border-border text-accent">
              {contextBadge}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSyncModal}
            aria-label={`সিঙ্ক অবস্থা: ${syncPillLabel}`}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1 min-h-[44px] min-w-[120px] rounded-full text-xs font-semibold border transition-colors whitespace-nowrap tabular-nums ${pillStyle}`}
          >
            <span className={`w-2 h-2 rounded-full ${dotStyle}`} />
            <span>{syncPillLabel}</span>
          </button>
          <CommandPalette />
          <DarkModeToggle />
        </div>
      </div>
    </>
  );
}
