import {
  NavLink,
  Outlet,
  useNavigate,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { useState, useEffect, useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { storageStatus } from "../lib/persistence";
import { getBackupFreshness } from "../lib/backup";
import { APP_VERSION } from "../lib/factoryReset";
import { CommandPalette } from "./CommandPalette";
import { getAppRouteTitle, TERM_LABELS } from "../lib/navigation";
import { CLASS_NAMES } from "../lib/classes";

import {
  DashboardIcon,
  RosterIcon,
  ReportCardIcon,
  SearchIcon,
  MoreIcon,
  SkillGapIcon,
  DataEntryIcon,
  ProgressIcon,
  QrIcon,
  ImportIcon,
  SettingsIcon,
  CheckIcon,
  ShieldCheckIcon,
  AppLogoMark,
} from "./Icons";

type NavItem = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  badge?: string;
};

const PRIMARY_NAV: NavItem[] = [
  { to: "/app", label: "ড্যাশবোর্ড", icon: DashboardIcon, end: true },
  { to: "/app/roster", label: "তালিকা", icon: RosterIcon },
  { to: "/app/report-card", label: "ফলাফল", icon: ReportCardIcon },
  { to: "/app/search", label: "অনুসন্ধান", icon: SearchIcon },
  { to: "#more", label: "আরও", icon: MoreIcon },
];

const BASE_SHEET_NAV: NavItem[] = [
  { to: "/app/skill-gap", label: "স্কিল-গ্যাপ হিটম্যাপ", icon: SkillGapIcon },
  { to: "/app/data-entry", label: "এন্ট্রি ককপিট", icon: DataEntryIcon },
  { to: "/app/mtr", label: "Progress ট্র্যাকিং", icon: ProgressIcon },
  { to: "/app/qr-ids", label: "QR আইডি", icon: QrIcon },
  { to: "/app/import", label: "ইমপোর্ট ও ব্যাকআপ", icon: ImportIcon },
  { to: "/app/settings", label: "সেটিংস", icon: SettingsIcon },
];

const ADMIN_SHEET_NAV: NavItem[] = [
  { to: "/app/admin", label: "অ্যাডমিন ড্যাশবোর্ড", icon: ShieldCheckIcon },
];

function linkClass({ isActive }: { isActive: boolean }) {
  return isActive
    ? "bg-white text-bd-green-900 font-semibold shadow-lg shadow-bd-green-900/10"
    : "text-white/80 hover:bg-white/10 hover:text-white hover:translate-x-0.5";
}

export default function Layout() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const school = useLiveQuery(() => db.school.get("school"));
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [storage, setStorage] = useState<{
    persisted: boolean;
    usagePercent: number;
  } | null>(null);
  const [backupFreshness, setBackupFreshness] = useState<{
    needsBackup: boolean;
    daysAgo: number | null;
    message: string;
  }>({ needsBackup: false, daysAgo: null, message: "" });

  const pageTitle = getAppRouteTitle(location.pathname);

  const contextBadge = useMemo(() => {
    const classIdParam =
      searchParams.get("classId") || searchParams.get("class");
    const termParam = searchParams.get("term");
    const rollParam = searchParams.get("roll");
    const parts: string[] = [];
    if (classIdParam) {
      const num = Number(classIdParam);
      parts.push(
        CLASS_NAMES[num] ? `${CLASS_NAMES[num]} শ্রেণি` : `ক্লাস ${classIdParam}`,
      );
    }
    if (rollParam) {
      parts.push(`রোল ${rollParam}`);
    }
    if (termParam && TERM_LABELS[termParam]) {
      parts.push(TERM_LABELS[termParam]);
    }
    return parts.join(" • ");
  }, [searchParams]);

  // Dynamic document.title update
  useEffect(() => {
    const schoolName = school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়";
    document.title = `${pageTitle} • ${schoolName}`;
  }, [pageTitle, school?.name]);

  // Escape key handler for accessible modal dismissal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (sheetOpen) setSheetOpen(false);
        if (userMenuOpen) setUserMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sheetOpen, userMenuOpen]);

  // Load storage and backup status once (side effect — must be useEffect, not useState initializer)
  useEffect(() => {
    let cancelled = false;
    storageStatus().then((s) => {
      if (s && !cancelled)
        setStorage({ persisted: s.persisted, usagePercent: s.usagePercent });
    });
    setBackupFreshness(getBackupFreshness());
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-full flex flex-col md:flex-row font-body bg-[#f8fafc] text-gray-900">
      {/* Accessible skip link: first focusable element for keyboard and screen reader users */}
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

      {/* Desktop sidebar — refined, professional */}
      <aside className="app-sidebar hidden md:flex md:flex-col md:w-[280px] md:shrink-0 bg-[#052e16] text-white relative overflow-hidden">
        {/* Subtle mesh */}
        <div className="absolute inset-0 opacity-20">
          <div className="absolute -top-24 -right-24 w-80 h-80 bg-emerald-600 rounded-full blur-[80px]" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-white/[0.04] to-transparent pointer-events-none" />

        {/* Header */}
        <div className="relative px-6 py-7 border-b border-white/10">
          <div className="flex items-center gap-3">
            <AppLogoMark size={42} />
            <div className="min-w-0">
              <h1 className="text-[15px] font-heading font-bold tracking-tight leading-tight truncate">
                {school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"}
              </h1>
              <p className="text-xs text-emerald-200/75 truncate">
                {(school as any)?.academicYear
                  ? `শিক্ষাবর্ষ ${(school as any).academicYear}`
                  : "অফলাইন PWA • স্মার্ট রেজাল্ট"}
              </p>
            </div>
          </div>

          {/* Storage indicator — subtle health badge */}
          <div className="mt-4 flex items-center gap-2 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${storage?.persisted ? "bg-emerald-400 shadow shadow-emerald-400/50" : "bg-amber-400 animate-pulse"}`}
            />
            <span className="inline-flex items-center gap-1 text-white/75">
              {storage?.persisted ? (
                <>
                  <span>স্থায়ী স্টোরেজ</span>
                  <CheckIcon size={12} className="text-emerald-400" />
                </>
              ) : (
                "স্টোরেজ চেক হচ্ছে…"
              )}
            </span>
            {storage && storage.usagePercent > 0 && (
              <span className="ml-auto text-white/50">
                {storage.usagePercent}%
              </span>
            )}
          </div>
        </div>

        <nav className="relative flex flex-col p-3 gap-1 flex-1 overflow-y-auto">
          <p className="px-3 pt-2 pb-1 text-xs font-semibold tracking-widest text-emerald-200 uppercase">
            মেনু
          </p>
          {PRIMARY_NAV.filter((item) => item.to !== "#more").map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-200 ${linkClass({ isActive })}`
              }
            >
              <span className="w-8 h-8 rounded-lg bg-black/10 flex items-center justify-center">
                <item.icon className="w-4 h-4" />
              </span>
              {item.label}
            </NavLink>
          ))}
          <div className="my-3 border-t border-white/10" />
          <p className="px-3 pb-1 text-xs font-semibold tracking-widest text-emerald-200 uppercase">
            টুলস
          </p>
          {[
            ...BASE_SHEET_NAV,
            ...(profile?.role === "admin" ? ADMIN_SHEET_NAV : []),
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-200 ${linkClass({ isActive })}`
              }
            >
              <span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                <item.icon className="w-4 h-4" />
              </span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* User footer — professional */}
        <div className="relative p-3 border-t border-white/10">
          <div className="relative">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              aria-label="ব্যবহারকারী মেনু"
              aria-expanded={userMenuOpen}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/10 transition-colors text-left"
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white font-bold text-sm">
                {(profile as any)?.full_name?.[0] ||
                  profile?.email?.[0]?.toUpperCase() ||
                  "অ"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {(profile as any)?.full_name || "অ্যাডমিন"}
                </p>
                <p className="text-xs text-white/80 truncate">
                  {profile?.email || ""}
                </p>
              </div>
              <svg
                className={`w-4 h-4 text-white/80 transition-transform ${userMenuOpen ? "rotate-180" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>

            {userMenuOpen && (
              <div className="absolute bottom-full left-0 right-0 mb-2 p-2 bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
                <div className="px-3 py-2 border-b border-gray-100">
                  <p className="text-sm font-medium text-gray-900 truncate">
                    {(profile as any)?.full_name}
                  </p>
                  <p className="text-xs text-gray-700 truncate">
                    {(profile as any)?.school?.name}
                  </p>
                </div>
                <button
                  onClick={handleSignOut}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-red-700 hover:bg-red-50 flex items-center gap-2 mt-1 font-medium"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2v1"
                    />
                  </svg>
                  লগআউট
                </button>
              </div>
            )}
          </div>
          <p className="mt-3 text-center text-xs text-emerald-100/90 font-medium">
            v{APP_VERSION} • অফলাইন • লোকাল DB
          </p>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-[#f8fafc]">
        {/* Mobile top bar — enhanced */}
        <header className="app-topbar md:hidden sticky top-0 z-10 bg-white/90 backdrop-blur-xl border-b border-gray-200 px-4 py-2.5 flex items-center justify-between no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <AppLogoMark size={32} />
            <div className="min-w-0">
              <h1 className="font-heading font-bold text-gray-900 truncate text-sm leading-tight">
                {school?.name || "বেজখণ্ড"}
              </h1>
              <p className="text-xs font-semibold text-emerald-900 truncate">
                {pageTitle}
                {contextBadge ? ` • ${contextBadge}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div
              className={`w-2.5 h-2.5 rounded-full ${storage?.persisted ? "bg-emerald-600" : "bg-amber-600"}`}
              title={
                storage?.persisted ? "স্থায়ী স্টোরেজ সক্রিয়" : "স্টোরেজ সক্রিয় হচ্ছে"
              }
            />
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              aria-label="ব্যবহারকারী মেনু"
              aria-expanded={userMenuOpen}
              className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-bold shadow-xs"
            >
              {(profile as any)?.full_name?.[0] || "অ"}
            </button>
          </div>
        </header>

        {/* Mobile backup warning banner */}
        {backupFreshness.needsBackup && (
          <div className="md:hidden bg-amber-50 border-b border-amber-300 px-4 py-2 flex items-center justify-between text-xs text-amber-950 no-print font-medium">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-amber-600 animate-pulse shrink-0" />
              <span className="truncate font-medium">
                {backupFreshness.daysAgo !== null
                  ? `শেষ ব্যাকআপ ${backupFreshness.daysAgo} দিন আগের`
                  : "ডেটা সুরক্ষায় ব্যাকআপ নিন"}
              </span>
            </div>
            <NavLink
              to="/app/import"
              className="shrink-0 font-bold text-amber-900 underline ml-2"
            >
              ব্যাকআপ →
            </NavLink>
          </div>
        )}

        {/* Mobile user menu */}
        {userMenuOpen && (
          <div
            className="md:hidden fixed inset-0 z-20"
            onClick={() => setUserMenuOpen(false)}
          >
            <div
              className="absolute top-14 right-4 w-64 bg-white rounded-2xl shadow-xl border border-gray-200 p-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-3 py-2 border-b border-gray-100">
                <p className="text-sm font-medium text-gray-900">
                  {(profile as any)?.full_name}
                </p>
                <p className="text-xs text-gray-600 truncate">
                  {profile?.email}
                </p>
              </div>
              <button
                onClick={handleSignOut}
                className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-red-700 hover:bg-red-50 mt-1 font-medium"
              >
                লগআউট
              </button>
            </div>
          </div>
        )}

        <div className="hidden md:flex items-center justify-between gap-3 px-8 py-3.5 border-b border-gray-200 bg-white/80 backdrop-blur-md no-print">
          <div className="flex items-center gap-2 text-sm text-slate-700">
            <span className="text-slate-600 font-medium">অ্যাপ</span>
            <span className="text-slate-400">/</span>
            <span className="font-heading font-semibold text-gray-900">
              {pageTitle}
            </span>
            {contextBadge && (
              <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 border border-emerald-300 text-emerald-900">
                {contextBadge}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {backupFreshness.needsBackup && (
              <NavLink
                to="/app/import"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-950 hover:bg-amber-100 transition-all shadow-sm"
                title="ব্রাউজার ক্যাশ সাফ হলে ডেটা সুরক্ষিত রাখতে ব্যাকআপ নিন"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
                <span>
                  ব্যাকআপ প্রয়োজন{" "}
                  {backupFreshness.daysAgo !== null
                    ? `(${backupFreshness.daysAgo} দিন পুরানো)`
                    : "(নতুন)"}
                </span>
                <span className="font-bold text-amber-900">→</span>
              </NavLink>
            )}
            <CommandPalette />
          </div>
        </div>
        <main
          id="app-main"
          tabIndex={-1}
          className="app-main flex-1 w-full mx-auto p-4 md:p-8 max-w-6xl pb-28 md:pb-8 focus:outline-none"
        >
          <Outlet />
        </main>

        {/* Footer — subtle, professional */}
        <footer className="hidden md:block border-t border-gray-200 bg-transparent text-slate-700 py-4 no-print">
          <div className="max-w-6xl mx-auto px-8 flex items-center justify-between text-xs font-medium">
            <span>
              © {new Date().getFullYear()} বেজখণ্ড ট্র্যাকার • লোকাল DB • PWA
            </span>
            <span className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-emerald-600 rounded-full animate-pulse" />
              অফলাইন রেডি
            </span>
          </div>
        </footer>
      </div>

      {/* Mobile bottom nav — pill style */}
      <nav
        aria-label="মোবাইল প্রধান নেভিগেশন"
        className="app-bottomnav md:hidden fixed bottom-0 inset-x-0 z-20 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 no-print"
      >
        <div className="mx-auto max-w-md rounded-[1.5rem] border border-gray-200 bg-white/95 shadow-[0_8px_30px_rgba(0,0,0,0.08)] backdrop-blur-xl flex items-center p-1.5 transition-all text-gray-800">
          {PRIMARY_NAV.map((item) => {
            if (item.to === "#more") {
              return (
                <button
                  key={item.to}
                  onClick={() => setSheetOpen(true)}
                  aria-label="আরও টুলস খুলুন"
                  aria-expanded={sheetOpen}
                  aria-controls="mobile-more-sheet"
                  className={`flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-2xl text-xs font-semibold transition-all ${
                    sheetOpen
                      ? "bg-bd-green-900 text-white shadow"
                      : "text-slate-700 hover:text-gray-950"
                  }`}
                >
                  <item.icon className="w-5 h-5 mb-0.5" />
                  {item.label}
                </button>
              );
            }
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-2xl text-xs font-medium transition-all ${
                    isActive
                      ? "bg-bd-green-900 text-white shadow font-semibold"
                      : "text-slate-700 hover:text-gray-950 hover:bg-gray-50"
                  }`
                }
              >
                <item.icon className="w-5 h-5 mb-0.5" />
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Mobile sheet — refined with focus trap */}
      {sheetOpen && (
        <>
          <div
            className="fixed inset-0 z-30 bg-gray-900/30 backdrop-blur-sm md:hidden"
            onClick={() => setSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-sheet-title"
            className="fixed bottom-0 inset-x-0 z-40 rounded-t-[2rem] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl md:hidden animate-slide-up max-h-[75vh] overflow-y-auto bg-white text-gray-900 border-t border-gray-200"
          >
            <div className="w-10 h-1 rounded-full mx-auto mb-5 bg-gray-300" />
            <div className="flex items-center justify-between mb-4">
              <h2
                id="mobile-more-sheet-title"
                className="font-heading font-bold text-gray-900 text-base"
              >
                আরও টুলস ও সেটিংস
              </h2>
              <span className="text-xs text-slate-700 font-mono font-medium">
                ESC দিয়ে বন্ধ
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                ...BASE_SHEET_NAV,
                ...(profile?.role === "admin" ? ADMIN_SHEET_NAV : []),
              ].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `p-4 rounded-2xl border text-left transition-all ${
                      isActive
                        ? "bg-bd-green-900 text-white border-bd-green-900 font-semibold shadow-md"
                        : "bg-gray-50 border-gray-200 text-gray-800 hover:border-gray-300 hover:bg-white"
                    }`
                  }
                  onClick={() => setSheetOpen(false)}
                >
                  <div className="w-9 h-9 rounded-xl bg-bd-green-50 text-bd-green-900 flex items-center justify-center mb-2.5">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold">{item.label}</div>
                </NavLink>
              ))}
            </div>
            <button
              onClick={() => setSheetOpen(false)}
              aria-label="মেনু বন্ধ করুন"
              className="mt-4 w-full py-3 rounded-2xl font-semibold transition-colors bg-gray-100 text-gray-800 hover:bg-gray-200 flex items-center justify-center gap-2"
            >
              <span>বন্ধ করুন</span>
              <span className="text-xs bg-gray-200 px-1.5 py-0.5 rounded text-gray-900 font-mono font-bold">
                ESC
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
