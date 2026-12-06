import { NavLink } from "react-router-dom";
import { ATTENDANCE_NAV_ITEM, type NavItem } from "../../lib/layoutNavConfig";

export interface MobileNavGroupsProps {
  readonly groups: ReadonlyArray<{
    id: string;
    title: string;
    items: NavItem[];
  }>;
  readonly onNavigate: () => void;
}

/**
 * Daily attendance highlight card and categorized navigation grid for MobileNavDrawer.
 */
export function MobileNavGroups({ groups, onNavigate }: MobileNavGroupsProps) {
  return (
    <div className="space-y-4">
      <NavLink
        to={ATTENDANCE_NAV_ITEM.to}
        onClick={onNavigate}
        className={({ isActive }) =>
          `p-3.5 rounded-2xl border flex items-center gap-3 min-h-[56px] transition-all ${
            isActive
              ? "bg-bd-green-900 text-white border-bd-green-900 font-semibold shadow-md"
              : "bg-accent-subtle border-border text-text-primary hover:bg-bg-secondary"
          }`
        }
      >
        {({ isActive }) => (
          <>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isActive
                  ? "bg-white/15 text-white"
                  : "bg-bd-green-800 text-white"
              }`}
            >
              <ATTENDANCE_NAV_ITEM.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold">
                {ATTENDANCE_NAV_ITEM.label}
              </div>
              <div className="text-xs opacity-80">
                {ATTENDANCE_NAV_ITEM.subtitle}
              </div>
            </div>
          </>
        )}
      </NavLink>

      {groups.map((group) => (
        <div key={group.id}>
          <p className="text-xs font-bold text-text-tertiary mb-2 px-1">
            {group.title}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `p-3.5 rounded-2xl border text-left transition-all flex items-center gap-2.5 min-h-[56px] ${
                    isActive
                      ? "bg-bd-green-900 text-white border-bd-green-900 font-semibold shadow-md"
                      : "bg-surface-raised border-border text-text-primary hover:bg-bg-secondary"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive
                          ? "bg-white/15 text-white"
                          : "bg-accent-subtle text-accent"
                      }`}
                    >
                      <item.icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs sm:text-sm font-semibold leading-tight">
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
