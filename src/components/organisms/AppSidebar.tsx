import { toBn } from "../../lib/numerals";
import { prefetchRoute } from "../../lib/routePrefetch";
import { resolveSchoolDisplayName } from "../../lib/schoolDefaults";
import { Link, NavLink } from "react-router-dom";
import {
  ADMIN_SYSTEM_ITEM,
  BASE_SYSTEM_ITEMS,
  DAILY_GROUP,
  FLN_ANALYTICS_GROUP,
  STUDENT_GROUP,
  type NavItem,
} from "../../lib/layoutNavConfig";
import type { LocalProfile, School } from "../../types";
import { AppLogoMark, CheckIcon } from "../atoms";
import { SidebarUserFooter } from "./SidebarUserFooter";

export interface AppSidebarProps {
  readonly school: School | undefined;
  readonly profile: LocalProfile | null;
  readonly storage: { persisted: boolean; usagePercent: number } | null;
  readonly userMenuOpen: boolean;
  readonly onToggleUserMenu: () => void;
  readonly onSignOut: () => void;
  readonly filterNavItems: (items: NavItem[]) => NavItem[];
}

function linkClass({ isActive }: { isActive: boolean }) {
  return isActive
    ? "bg-white text-emerald-950 dark:bg-emerald-800 dark:text-white font-semibold shadow-lg shadow-black/10"
    : "text-white/80 hover:bg-white/10 hover:text-white hover:translate-x-0.5";
}

/**
 * Desktop navigation sidebar organism with storage status, nav groups, and user account popover.
 */
export function AppSidebar({
  school,
  profile,
  storage,
  userMenuOpen,
  onToggleUserMenu,
  onSignOut,
  filterNavItems,
}: AppSidebarProps) {
  const navGroups = [
    DAILY_GROUP,
    STUDENT_GROUP,
    FLN_ANALYTICS_GROUP,
    {
      id: "system",
      title: "সিস্টেম ও ব্যাকআপ",
      items: [...BASE_SYSTEM_ITEMS, ADMIN_SYSTEM_ITEM],
    },
  ]
    .map((group) => ({ ...group, items: filterNavItems(group.items) }))
    .filter((group) => group.items.length > 0);

  return (
    <aside className="app-sidebar hidden md:flex md:flex-col md:w-[240px] lg:w-[280px] md:shrink-0 z-20 bg-emerald-950 text-white relative overflow-hidden">
      <div className="absolute inset-0 opacity-20">
        <div className="absolute -top-24 -right-24 w-80 h-80 bg-emerald-600 rounded-full blur-[80px]" />
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-white/[0.04] to-transparent pointer-events-none" />

      <div className="relative px-6 py-7 border-b border-white/10">
        <Link
          to="/app"
          aria-label="হোম ড্যাশবোর্ডে ফিরে যান"
          className="flex items-center gap-3 rounded-xl hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 transition-opacity"
        >
          <AppLogoMark size={42} />
          <div className="min-w-0">
            <h1 className="text-body font-heading font-bold leading-tight truncate">
              {resolveSchoolDisplayName(school?.name)}
            </h1>
            <p className="text-xs text-emerald-200/75 truncate">
              {school?.academicYear
                ? `শিক্ষাবর্ষ ${toBn(school.academicYear)}`
                : "অফলাইন PWA • স্মার্ট রেজাল্ট"}
            </p>
          </div>
        </Link>

        <div className="mt-4 flex items-center gap-2 text-xs">
          <span
            className={`w-2 h-2 rounded-full ${
              storage === null
                ? "bg-amber-400 animate-pulse"
                : storage.persisted
                  ? "bg-emerald-400 shadow shadow-emerald-400/50"
                  : "bg-sky-400"
            }`}
          />
          <span className="inline-flex items-center gap-1 text-white/80">
            {storage === null ? (
              "স্টোরেজ চেক হচ্ছে…"
            ) : storage.persisted ? (
              <>
                <span>স্থায়ী স্টোরেজ</span>
                <CheckIcon size={12} className="text-emerald-400" />
              </>
            ) : (
              "লোকাল স্টোরেজ সক্রিয়"
            )}
          </span>
          {storage && storage.usagePercent > 0 && (
            <span className="ml-auto text-white/50">
              {storage.usagePercent}%
            </span>
          )}
        </div>
      </div>

      <nav
        aria-label="প্রধান সাইডবার নেভিগেশন"
        className="relative flex flex-col p-3 gap-1 flex-1 overflow-y-auto"
      >
        {navGroups.map((group, groupIdx) => (
          <div
            key={group.id}
            className={
              groupIdx > 0 ? "mt-2.5 pt-2.5 border-t border-white/10" : ""
            }
          >
            <p className="px-3 pb-1.5 text-overline font-bold uppercase tracking-wider text-emerald-200/80">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end ?? false}
                  onMouseEnter={() => prefetchRoute(item.to)}
                  onFocus={() => prefetchRoute(item.to)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 min-h-[44px] rounded-xl text-sm transition-all duration-200 ${linkClass({ isActive })}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isActive
                            ? "bg-emerald-900/15 text-emerald-950 dark:bg-white/15 dark:text-white"
                            : "bg-white/10 text-emerald-100"
                        }`}
                      >
                        <item.icon className="w-4 h-4" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <SidebarUserFooter
        profile={profile}
        userMenuOpen={userMenuOpen}
        onToggleUserMenu={onToggleUserMenu}
        onSignOut={onSignOut}
      />
    </aside>
  );
}
