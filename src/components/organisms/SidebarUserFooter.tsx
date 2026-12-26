import { PwaInstallButton } from "./PwaInstallButton";
import { APP_VERSION } from "../../lib/factoryReset";
import type { LocalProfile } from "../../types";

export interface SidebarUserFooterProps {
  readonly profile: LocalProfile | null;
  readonly userMenuOpen: boolean;
  readonly onToggleUserMenu: () => void;
  readonly onSignOut: () => void;
}

/**
 * Sidebar account trigger, popover menu, and app version footer.
 */
export function SidebarUserFooter({
  profile,
  userMenuOpen,
  onToggleUserMenu,
  onSignOut,
}: SidebarUserFooterProps) {
  return (
    <div className="relative p-3 border-t border-white/10">
      <PwaInstallButton variant="sidebar" />
      <div className="relative">
        <button
          type="button"
          onClick={onToggleUserMenu}
          aria-label="ব্যবহারকারী মেনু"
          aria-expanded={userMenuOpen}
          className="w-full min-h-[44px] flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/10 transition-colors text-left"
        >
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white font-bold text-sm shrink-0">
            {profile?.full_name?.[0] ||
              profile?.email?.[0]?.toUpperCase() ||
              "অ"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate">
              {profile?.full_name || "অ্যাডমিন"}
            </p>
            <p className="text-xs text-white/80 truncate">
              {profile?.email || ""}
            </p>
          </div>
        </button>

        {userMenuOpen && (
          <div className="absolute bottom-full left-0 right-0 mb-2 p-2 bg-surface rounded-2xl shadow-xl border border-border overflow-hidden text-text-primary">
            <div className="px-3 py-2 border-b border-border-hairline">
              <p className="text-sm font-medium truncate">
                {profile?.full_name}
              </p>
              <p className="text-xs text-text-secondary truncate">
                {profile?.school?.name}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[44px] text-left px-3 py-2.5 rounded-xl text-sm text-danger hover:bg-danger-subtle flex items-center gap-2 mt-1 font-medium"
            >
              লগআউট
            </button>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-xs text-emerald-100/90 font-medium">
        v{APP_VERSION} • অফলাইন প্রস্তুত
      </p>
    </div>
  );
}
