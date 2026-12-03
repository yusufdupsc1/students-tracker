import React from "react";
import { NavLink } from "react-router-dom";
import {
  DashboardIcon,
  RosterIcon,
  DataEntryIcon,
  ReportCardIcon,
  MoreIcon,
} from "./Icons";

export interface NavItemDef {
  to: string;
  labelBn: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

export const PRIMARY_NAV_ITEMS: NavItemDef[] = [
  {
    to: "/app",
    labelBn: "ড্যাশবোর্ড",
    labelEn: "Dashboard",
    icon: DashboardIcon,
    end: true,
  },
  { to: "/app/roster", labelBn: "তালিকা", labelEn: "Roster", icon: RosterIcon },
  {
    to: "/app/data-entry",
    labelBn: "নম্বর এন্ট্রি",
    labelEn: "Data Entry",
    icon: DataEntryIcon,
  },
  {
    to: "/app/report-card",
    labelBn: "ফলাফল",
    labelEn: "Results",
    icon: ReportCardIcon,
  },
  { to: "#more", labelBn: "আরও", labelEn: "More", icon: MoreIcon },
];

export interface BottomNavProps {
  onMoreClick: () => void;
  isMoreOpen?: boolean;
  outboxCount?: number;
  className?: string;
}

/**
 * BottomNav — Flagship Mobile Navigation Primitive (<= 600px to < 1024px)
 * Adheres to The Flagship Design Constitution:
 * - Strictly <= 5 items to minimize cognitive load
 * - 48px minimum touch targets (enforced via min-h-[48px])
 * - Fluid, container-safe, handles env(safe-area-inset-bottom)
 * - Accessible ARIA current page indicators & roles
 * - RTL-safe logical spacing properties
 */
export function BottomNav({
  onMoreClick,
  isMoreOpen = false,
  outboxCount = 0,
  className = "",
}: BottomNavProps) {
  return (
    <nav
      aria-label="মোবাইল প্রধান নেভিগেশন"
      className={`app-bottomnav fixed bottom-0 inset-x-0 z-30 border-t border-border bg-surface shadow-lg no-print md:hidden pb-[env(safe-area-inset-bottom,0px)] ${className}`}
    >
      <div className="grid grid-cols-5 w-full h-[60px] max-w-lg mx-auto px-1 items-stretch">
        {PRIMARY_NAV_ITEMS.map((item) => {
          if (item.to === "#more") {
            return (
              <button
                key={item.to}
                type="button"
                onClick={onMoreClick}
                aria-label="আরও মেনু খুলুন"
                aria-expanded={isMoreOpen}
                aria-controls="mobile-more-sheet"
                className={`relative flex flex-col items-center justify-center min-h-[48px] py-1 px-1 rounded-md text-text-secondary hover:text-accent active:scale-95 transition-all ${
                  isMoreOpen ? "text-accent font-bold" : ""
                }`}
              >
                <div className="relative">
                  <item.icon className="w-5 h-5 transition-transform" />
                  {outboxCount > 0 && (
                    <span
                      aria-label={`${outboxCount}টি সিঙ্ক অপেক্ষমাণ`}
                      className="absolute -top-1 -right-2 px-1.5 py-0.5 text-micro font-bold text-white bg-warning rounded-full border border-surface tabular-nums"
                    >
                      {outboxCount}
                    </span>
                  )}
                </div>
                <span className="text-caption mt-0.5 leading-tight font-heading truncate max-w-full">
                  {item.labelBn}
                </span>
                {isMoreOpen && (
                  <span className="absolute top-0 inset-x-3 h-0.5 bg-accent rounded-full" />
                )}
              </button>
            );
          }

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end ?? false}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center min-h-[48px] py-1 px-1 rounded-md text-text-secondary hover:text-accent active:scale-95 transition-all ${
                  isActive ? "text-accent font-bold" : ""
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon
                    className={`w-5 h-5 transition-transform ${isActive ? "scale-110" : ""}`}
                  />
                  <span className="text-caption mt-0.5 leading-tight font-heading truncate max-w-full">
                    {item.labelBn}
                  </span>
                  {isActive && (
                    <span className="absolute top-0 inset-x-3 h-0.5 bg-accent rounded-full" />
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
