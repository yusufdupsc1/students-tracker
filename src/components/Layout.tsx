import {
  NavLink,
  Outlet,
  useNavigate,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { useState, useEffect, useMemo, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import {
  can,
  deriveActorFromVerifiedUser,
  type Action,
  type ResourceType,
} from "../auth/policy";
import { storageStatus } from "../lib/persistence";
import { getBackupFreshness, downloadBackup } from "../lib/backup";
import { APP_VERSION } from "../lib/factoryReset";
import { CommandPalette } from "./CommandPalette";
import { DarkModeToggle } from "./DarkModeToggle";
import { getAppRouteTitle, TERM_LABELS } from "../lib/navigation";
import { reportError } from "../lib/errorReporter";
import { parseAppSearchParams } from "../lib/boundarySchemas";
import { CLASS_NAMES } from "../lib/classes";
import { BottomNav } from "./BottomNav";
import { InstallPrompt } from "./InstallPrompt";
import { SyncStatusModal } from "./SyncStatusModal";
import { useSyncStatus } from "../hooks/useSyncStatus";
import { toBn } from "../lib/numerals";

import {
  DashboardIcon,
  RosterIcon,
  ReportCardIcon,
  SearchIcon,
  SkillGapIcon,
  DataEntryIcon,
  ProgressIcon,
  QrIcon,
  ImportIcon,
  SettingsIcon,
  CheckIcon,
  ShieldCheckIcon,
  AppLogoMark,
  CalendarIcon,
  SparklesIcon,
  EditIcon,
} from "./Icons";

type NavItem = {
  to: string;
  label: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  policy?: { resource: ResourceType; action: Action };
};

type NavGroup = {
  id: string;
  title: string;
  items: NavItem[];
};

const ATTENDANCE_NAV_ITEM: NavItem = {
  to: "/app/attendance",
  label: "দৈনিক উপস্থিতি",
  subtitle: "সব শ্রেণির দৈনিক হাজিরা দ্রুত গ্রহণ করুন",
  icon: CalendarIcon,
  policy: { resource: "attendance", action: "read" },
};

const DAILY_GROUP: NavGroup = {
  id: "daily",
  title: "দৈনন্দিন কার্যক্রম",
  items: [
    { to: "/app", label: "ড্যাশবোর্ড", icon: DashboardIcon, end: true },
    ATTENDANCE_NAV_ITEM,
    {
      to: "/app/data-entry",
      label: "নম্বর এন্ট্রি",
      icon: DataEntryIcon,
      policy: { resource: "marks", action: "update" },
    },
    {
      to: "/app/report-card",
      label: "ফলাফল কার্ড",
      icon: ReportCardIcon,
      policy: { resource: "report_card", action: "read" },
    },
  ],
};

const STUDENT_GROUP: NavGroup = {
  id: "students",
  title: "শিক্ষার্থী ব্যবস্থাপনা",
  items: [
    {
      to: "/app/roster",
      label: "শ্রেণি তালিকা",
      icon: RosterIcon,
      policy: { resource: "student", action: "read" },
    },
    {
      to: "/app/search",
      label: "শিক্ষার্থী অনুসন্ধান",
      icon: SearchIcon,
      policy: { resource: "student", action: "read" },
    },
    {
      to: "/app/qr-ids",
      label: "QR আইডি",
      icon: QrIcon,
      policy: { resource: "qr_ids", action: "read" },
    },
  ],
};

const FLN_ANALYTICS_GROUP: NavGroup = {
  id: "analytics",
  title: "FLN ও বিশ্লেষণ",
  items: [
    {
      to: "/app/fln",
      label: "FLN ককপিট",
      icon: SparklesIcon,
      policy: { resource: "fln", action: "read" },
    },
    {
      to: "/app/fln-entry",
      label: "FLN রুব্রিক এন্ট্রি",
      icon: EditIcon,
      policy: { resource: "fln", action: "update" },
    },
    {
      to: "/app/skill-gap",
      label: "স্কিল-গ্যাপ হিটম্যাপ",
      icon: SkillGapIcon,
      policy: { resource: "fln", action: "read" },
    },
    {
      to: "/app/mtr",
      label: "Progress ট্র্যাকিং",
      icon: ProgressIcon,
      policy: { resource: "mtr", action: "read" },
    },
  ],
};

const BASE_SYSTEM_ITEMS: NavItem[] = [
  {
    to: "/app/import",
    label: "ইমপোর্ট ও ব্যাকআপ",
    icon: ImportIcon,
    policy: { resource: "import", action: "import" },
  },
  {
    to: "/app/settings",
    label: "সেটিংস",
    icon: SettingsIcon,
    policy: { resource: "settings", action: "update" },
  },
];

const ADMIN_SYSTEM_ITEM: NavItem = {
  to: "/app/admin",
  label: "অ্যাডমিন ড্যাশবোর্ড",
  icon: ShieldCheckIcon,
  policy: { resource: "users", action: "manage" },
};

function linkClass({ isActive }: { isActive: boolean }) {
  return isActive
    ? "bg-white text-emerald-950 dark:bg-emerald-800 dark:text-white font-semibold shadow-lg shadow-black/10"
    : "text-white/80 hover:bg-white/10 hover:text-white hover:translate-x-0.5";
}

export default function Layout() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const desktopUserMenuRef = useRef<HTMLDivElement>(null);
  const mobileSheetRef = useRef<HTMLDivElement>(null);
  const school = useLiveQuery(() => db.school.get("school"));
  const { profile, actor, signOut } = useAuth();
  const verifiedActor = actor ?? deriveActorFromVerifiedUser(profile);
  const filterNavItems = (items: NavItem[]) =>
    items.filter(
      (item) =>
        !item.policy ||
        can(verifiedActor, item.policy.action, {
          type: item.policy.resource,
          schoolId: verifiedActor?.scope.schoolId,
        }).allow,
    );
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
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const pageTitle = getAppRouteTitle(location.pathname);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const sync = useSyncStatus();
  const pendingTotal =
    sync.counts.pending + sync.counts.inflight + sync.counts.failed;
  const issueTotal = sync.counts.dead + sync.conflicts.length;
  const syncPillLabel =
    sync.status === "offline"
      ? pendingTotal > 0
        ? `অফলাইন (${toBn(pendingTotal)})`
        : "অফলাইন"
      : sync.status === "error"
        ? `সিঙ্ক ত্রুটি (${toBn(issueTotal || sync.counts.failed)})`
        : sync.status === "pending"
          ? `অপেক্ষমাণ (${toBn(pendingTotal)})`
          : "সিঙ্কড";
  const syncPillStyle =
    sync.status === "offline"
      ? "bg-amber-50 dark:bg-amber-950/60 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-800"
      : sync.status === "error"
        ? "bg-rose-50 dark:bg-rose-950/60 text-rose-950 dark:text-rose-200 border-rose-300 dark:border-rose-800"
        : sync.status === "pending"
          ? "bg-sky-50 dark:bg-sky-950/60 text-sky-950 dark:text-sky-200 border-sky-300 dark:border-sky-800"
          : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800";
  const syncDotStyle =
    sync.status === "offline"
      ? "bg-amber-600"
      : sync.status === "error"
        ? "bg-rose-600 animate-pulse"
        : sync.status === "pending"
          ? "bg-sky-600 animate-pulse"
          : "bg-emerald-600";

  const contextBadge = useMemo(() => {
    const parsedParams = parseAppSearchParams(searchParams);
    const classIdParam = parsedParams.classId;
    const termParam = parsedParams.term;
    const rollParam = parsedParams.roll;
    const parts: string[] = [];
    if (classIdParam) {
      parts.push(
        CLASS_NAMES[classIdParam]
          ? `${CLASS_NAMES[classIdParam]} শ্রেণি`
          : `ক্লাস ${classIdParam}`,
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

  // Escape key & outside-click handler for accessible modal/menu dismissal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (sheetOpen) setSheetOpen(false);
        if (userMenuOpen) setUserMenuOpen(false);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (
        userMenuOpen &&
        desktopUserMenuRef.current &&
        !desktopUserMenuRef.current.contains(e.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [sheetOpen, userMenuOpen]);

  // Focus management & Tab trap for Mobile More sheet
  useEffect(() => {
    if (!sheetOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const sheetEl = mobileSheetRef.current;
    const getFocusable = () =>
      sheetEl
        ? Array.from(
            sheetEl.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          )
        : [];
    const focusables = getFocusable();
    focusables[0]?.focus();

    const handleTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", handleTab);
    return () => {
      window.removeEventListener("keydown", handleTab);
      prevFocused?.focus();
    };
  }, [sheetOpen]);

  // Load storage and backup status once (side effect — must be useEffect, not useState initializer)
  useEffect(() => {
    let cancelled = false;
    void storageStatus()
      .then((s) => {
        if (s && !cancelled)
          setStorage({ persisted: s.persisted, usagePercent: s.usagePercent });
      })
      .catch((err: unknown) => {
        reportError(err, "Layout.storageStatus");
      });
    setBackupFreshness(getBackupFreshness());
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      setBannerDismissed(
        sessionStorage.getItem("backup-banner-dismissed") === "1",
      );
    } catch (err) {
      reportError(err, "Layout.readBackupBannerDismissed");
      setBannerDismissed(false);
    }
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "bejkhonda-last-backup") {
        setBackupFreshness(getBackupFreshness());
        setBannerDismissed(false);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const handleBackupNow = async () => {
    try {
      await downloadBackup();
      setBackupFreshness(getBackupFreshness());
      setBannerDismissed(true);
      try {
        sessionStorage.setItem("backup-banner-dismissed", "1");
      } catch (storageErr) {
        reportError(storageErr, "Layout.persistBackupBannerDismissed");
      }
    } catch (err) {
      reportError(err, "Layout.handleBackupNow");
      // banner stays visible so the user can retry
    }
  };

  return (
    <div className="min-h-full flex flex-col md:flex-row relative font-body bg-surface text-gray-900 dark:bg-gray-900 dark:text-gray-100 dm-surface dm-text-primary">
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
      <aside className="app-sidebar hidden md:flex md:flex-col md:w-[240px] lg:w-[280px] md:shrink-0 z-20 bg-emerald-950 text-white relative overflow-hidden dark:bg-emerald-950 dark:text-white">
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
              <h1 className="text-body font-heading font-bold leading-tight truncate">
                {school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"}
              </h1>
              <p className="text-xs text-emerald-200/75 truncate">
                {school?.academicYear
                  ? `শিক্ষাবর্ষ ${school.academicYear}`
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

        <nav
          aria-label="প্রধান সাইডবার নেভিগেশন"
          className="relative flex flex-col p-3 gap-1 flex-1 overflow-y-auto"
        >
          {[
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
            .filter((group) => group.items.length > 0)
            .map((group, groupIdx) => (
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
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-all duration-200 ${linkClass({ isActive })}`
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

        {/* User footer — professional */}
        <div
          className="relative p-3 border-t border-white/10"
          ref={desktopUserMenuRef}
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              aria-label="ব্যবহারকারী মেনু"
              aria-expanded={userMenuOpen}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/10 transition-colors text-left"
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white font-bold text-sm">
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
              <div className="absolute bottom-full left-0 right-0 mb-2 p-2 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-gray-100 dark:border-slate-800 overflow-hidden">
                <div className="px-3 py-2 border-b border-gray-100 dark:border-slate-800">
                  <p className="text-sm font-medium text-gray-900 dark:text-slate-100 truncate">
                    {profile?.full_name}
                  </p>
                  <p className="text-xs text-gray-700 dark:text-slate-400 truncate">
                    {profile?.school?.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 mt-1 font-medium"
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
            v{APP_VERSION} • অফলাইন প্রস্তুত
          </p>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-surface dark:bg-gray-900">
        {/* Mobile top bar — enhanced */}
        <header className="app-topbar md:hidden sticky top-0 z-10 bg-white/90 backdrop-blur-xl border-b border-gray-200 px-4 py-2.5 flex items-center justify-between no-print dark:bg-gray-900/90 dark:border-gray-700">
          <div className="flex items-center gap-2.5 min-w-0">
            <AppLogoMark size={32} />
            <div className="min-w-0">
              <h1 className="font-heading font-bold text-gray-900 dark:text-white truncate text-sm leading-tight">
                {school?.name || "বেজখণ্ড"}
              </h1>
              <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-400 truncate">
                {pageTitle}
                {contextBadge ? ` • ${contextBadge}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <NavLink
              to="/app/attendance"
              aria-label="দৈনিক উপস্থিতি নিন"
              className={({ isActive }) =>
                `inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold border transition-colors shrink-0 ${
                  isActive
                    ? "bg-bd-green-800 text-white border-bd-green-800"
                    : "bg-emerald-50 dark:bg-emerald-950/60 text-bd-green-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                }`
              }
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>উপস্থিতি</span>
            </NavLink>
            <div
              className={`w-2.5 h-2.5 rounded-full ${storage?.persisted ? "bg-emerald-600" : "bg-amber-600"}`}
              title={
                storage?.persisted ? "স্থায়ী স্টোরেজ সক্রিয়" : "স্টোরেজ সক্রিয় হচ্ছে"
              }
            />
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              aria-label={`সিঙ্ক অবস্থা: ${syncPillLabel}`}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold border transition-colors ${syncPillStyle}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${syncDotStyle}`} />
              <span>{syncPillLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              aria-label="ব্যবহারকারী মেনু"
              aria-expanded={userMenuOpen}
              className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-bold shadow-xs"
            >
              {profile?.full_name?.[0] || "অ"}
            </button>
          </div>
        </header>

        {/* Mobile user menu */}
        {userMenuOpen && (
          <div
            className="md:hidden fixed inset-0 z-20"
            onClick={() => setUserMenuOpen(false)}
          >
            <div
              className="absolute top-14 right-4 w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-gray-200 dark:border-slate-800 p-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-3 py-2 border-b border-gray-100 dark:border-slate-800">
                <p className="text-sm font-medium text-gray-900 dark:text-slate-100">
                  {profile?.full_name}
                </p>
                <p className="text-xs text-gray-600 dark:text-slate-400 truncate">
                  {profile?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 mt-1 font-medium"
              >
                লগআউট
              </button>
            </div>
          </div>
        )}

        <div className="hidden md:flex items-center justify-between gap-3 px-6 lg:px-8 py-3.5 border-b border-gray-200 bg-white/80 backdrop-blur-md no-print dark:border-gray-700 dark:bg-gray-800/80">
          <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <span className="text-slate-600 dark:text-slate-400 font-medium">
              অ্যাপ
            </span>
            <span className="text-slate-400">/</span>
            <span className="font-heading font-semibold text-gray-900 dark:text-gray-100">
              {pageTitle}
            </span>
            {contextBadge && (
              <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300">
                {contextBadge}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              aria-label={`সিঙ্ক অবস্থা: ${syncPillLabel}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${syncPillStyle}`}
            >
              <span className={`w-2 h-2 rounded-full ${syncDotStyle}`} />
              <span>{syncPillLabel}</span>
            </button>
            <CommandPalette />
            <DarkModeToggle />
          </div>
        </div>
        <main
          id="app-main"
          tabIndex={-1}
          className="app-main flex-1 w-full mx-auto p-4 md:p-6 lg:p-8 max-w-6xl pb-24 md:pb-0 focus:outline-none dark:bg-gray-900 dm-surface"
        >
          {backupFreshness.needsBackup && !bannerDismissed && (
            <div
              role="alert"
              className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs sm:text-sm text-amber-950 dark:text-amber-200 flex items-center justify-between gap-3 font-medium mb-4 no-print shadow-xs"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-amber-600 animate-pulse shrink-0" />
                <span>{backupFreshness.message}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleBackupNow()}
                  className="btn-primary text-xs sm:text-sm px-3 py-1.5"
                >
                  এখনই ব্যাকআপ নিন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBannerDismissed(true);
                    try {
                      sessionStorage.setItem("backup-banner-dismissed", "1");
                    } catch (storageErr) {
                      reportError(storageErr, "Layout.dismissBackupBanner");
                    }
                  }}
                  className="text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100 p-1 text-base leading-none"
                  aria-label="ব্যাকআপ বার্তা বন্ধ করুন"
                >
                  ×
                </button>
              </div>
            </div>
          )}
          <Outlet />
        </main>

        {/* Footer — subtle, professional */}
        <footer className="hidden md:block border-t border-gray-200 dark:border-gray-800 bg-transparent text-slate-700 dark:text-slate-300 py-4 no-print">
          <div className="max-w-6xl mx-auto px-8 flex items-center justify-between text-xs font-medium">
            <span>© {new Date().getFullYear()} bdgps • নিরাপদ ও অফলাইন</span>
            <span className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-emerald-600 dark:bg-emerald-400 rounded-full animate-pulse" />
              অফলাইন রেডি
            </span>
          </div>
        </footer>
      </div>

      {/* Mobile bottom nav — premium flagship sticky bottom (mobile only) */}
      <BottomNav
        onMoreClick={() => setSheetOpen(true)}
        isMoreOpen={sheetOpen}
      />

      {/* PWA Install Prompt UX */}
      <InstallPrompt />

      {/* Mobile sheet — refined with focus trap */}
      {sheetOpen && (
        <>
          <div
            className="fixed inset-0 z-30 bg-gray-900/30 backdrop-blur-sm md:hidden"
            onClick={() => setSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={mobileSheetRef}
            id="mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-sheet-title"
            className="fixed bottom-0 inset-x-0 z-40 rounded-t-[2rem] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl md:hidden animate-slide-up max-h-[75vh] overflow-y-auto bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 border-t border-gray-200 dark:border-gray-800"
          >
            <div className="w-10 h-1 rounded-full mx-auto mb-5 bg-gray-300 dark:bg-gray-700" />
            <div className="flex items-center justify-between mb-4">
              <h2
                id="mobile-more-sheet-title"
                className="font-heading font-bold text-gray-900 dark:text-gray-100 text-base"
              >
                আরও টুলস ও সেটিংস
              </h2>
              <div className="flex items-center gap-2">
                <DarkModeToggle />
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono font-medium">
                  ESC
                </span>
              </div>
            </div>
            <div className="space-y-4">
              {/* Highlighted Quick Action on Mobile */}
              <NavLink
                to={ATTENDANCE_NAV_ITEM.to}
                onClick={() => setSheetOpen(false)}
                className={({ isActive }) =>
                  `p-3.5 rounded-2xl border flex items-center gap-3 transition-all ${
                    isActive
                      ? "bg-bd-green-900 text-white border-bd-green-900 font-semibold shadow-md"
                      : "bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50"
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

              {[
                {
                  id: "mobile-students",
                  title: "শিক্ষার্থী ও আইডি",
                  items: [
                    STUDENT_GROUP.items[1],
                    STUDENT_GROUP.items[2],
                  ].filter((item) => item !== undefined),
                },
                FLN_ANALYTICS_GROUP,
                {
                  id: "mobile-system",
                  title: "সিস্টেম ও ব্যাকআপ",
                  items: [...BASE_SYSTEM_ITEMS, ADMIN_SYSTEM_ITEM],
                },
              ]
                .map((group) => ({
                  ...group,
                  items: filterNavItems(group.items),
                }))
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <div key={group.id}>
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2 px-1">
                      {group.title}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {group.items.map((item) => (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          onClick={() => setSheetOpen(false)}
                          className={({ isActive }) =>
                            `p-3.5 rounded-2xl border text-left transition-all flex items-center gap-2.5 min-h-[56px] ${
                              isActive
                                ? "bg-bd-green-900 text-white border-bd-green-900 font-semibold shadow-md"
                                : "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-white dark:hover:bg-gray-700"
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                  isActive
                                    ? "bg-white/15 text-white"
                                    : "bg-bd-green-50 dark:bg-bd-green-900/30 text-bd-green-900 dark:text-bd-green-400"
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
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              aria-label="মেনু বন্ধ করুন"
              className="mt-4 w-full py-3 rounded-2xl font-semibold transition-colors bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 flex items-center justify-center gap-2"
            >
              <span>বন্ধ করুন</span>
              <span className="text-xs bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded text-gray-900 dark:text-gray-100 font-mono font-bold">
                ESC
              </span>
            </button>
          </div>
        </>
      )}

      <SyncStatusModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        status={sync.status}
        counts={sync.counts}
        runtime={sync.runtime}
        deadItems={sync.deadItems}
        conflicts={sync.conflicts}
        onRetrySync={sync.retryNow}
        onReplayDead={sync.replayDead}
        onExportDeadJson={sync.exportDeadJson}
        onResolveConflict={sync.resolveConflict}
      />
    </div>
  );
}
