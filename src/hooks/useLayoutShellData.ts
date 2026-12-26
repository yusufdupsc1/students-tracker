import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { can, deriveActorFromVerifiedUser } from "../auth/policy";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../db/schema";
import { downloadBackup, getBackupFreshness } from "../lib/backup";
import { parseAppSearchParams } from "../lib/lightweightParsers";
import { CLASS_NAMES } from "../lib/classes";
import { reportError } from "../lib/errorReporter";
import type { NavItem } from "../lib/layoutNavConfig";
import { getAppRouteTitle, TERM_LABELS } from "../lib/navigation";
import { toBn } from "../lib/numerals";
import { storageStatus } from "../lib/persistence";
import { useSyncStatus } from "./useSyncStatus";

export function useLayoutShellData() {
  const { profile, actor, signOut } = useAuth();
  const verifiedActor = actor ?? deriveActorFromVerifiedUser(profile);
  const activeSchoolId = verifiedActor?.scope.schoolId;
  const school = useLiveQuery(
    async () =>
      activeSchoolId
        ? ((await db.school.get(activeSchoolId)) ??
          (await db.school.get("school")))
        : db.school.get("school"),
    [activeSchoolId],
  );
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const sync = useSyncStatus();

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

  const contextBadge = useMemo(() => {
    const parsed = parseAppSearchParams(searchParams);
    const parts: string[] = [];
    if (parsed.classId) {
      parts.push(
        CLASS_NAMES[parsed.classId]
          ? `${CLASS_NAMES[parsed.classId]} শ্রেণি`
          : `ক্লাস ${parsed.classId}`,
      );
    }
    if (parsed.roll) parts.push(`রোল ${parsed.roll}`);
    const termLabel = parsed.term ? TERM_LABELS[parsed.term] : undefined;
    if (termLabel) {
      parts.push(termLabel);
    }
    return parts.join(" • ");
  }, [searchParams]);

  useEffect(() => {
    const schoolName = school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়";
    document.title = `${pageTitle} • ${schoolName}`;
  }, [pageTitle, school?.name]);

  useEffect(() => {
    let cancelled = false;
    void storageStatus()
      .then((s) => {
        if (s && !cancelled)
          setStorage({ persisted: s.persisted, usagePercent: s.usagePercent });
      })
      .catch((err: unknown) => reportError(err, "Layout.storageStatus"));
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

  const filterNavItems = (items: NavItem[]) =>
    items.filter(
      (item) =>
        !item.policy ||
        can(verifiedActor, item.policy.action, {
          type: item.policy.resource,
          schoolId: verifiedActor?.scope.schoolId,
        }).allow,
    );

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

  const dismissBackupBanner = () => {
    setBannerDismissed(true);
    try {
      sessionStorage.setItem("backup-banner-dismissed", "1");
    } catch (err) {
      reportError(err, "Layout.dismissBackupBanner");
    }
  };

  const backupNow = async () => {
    try {
      await downloadBackup();
      setBackupFreshness(getBackupFreshness());
      dismissBackupBanner();
    } catch (err) {
      reportError(err, "Layout.handleBackupNow");
    }
  };

  const handleSignOut = async () => {
    await signOut();
    void navigate("/login", { replace: true });
  };

  return {
    school,
    profile,
    storage,
    backupFreshness,
    bannerDismissed,
    pageTitle,
    contextBadge,
    sync,
    syncPillLabel,
    filterNavItems,
    dismissBackupBanner,
    backupNow,
    handleSignOut,
  };
}
