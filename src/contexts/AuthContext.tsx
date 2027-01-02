import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { db, DB_INIT_TIMEOUT_MS, type SafeDbOpenResult } from "../db/schema";
import { ensureSchoolCoreDefaults } from "../db/seed";
import { deriveActorFromVerifiedUser, type Actor } from "../auth/policy";
import { reportError } from "../lib/errorReporter";
import {
  getStoredSession,
  setStoredSession,
  clearStoredSession,
  signInLocal,
  hydrateLocalUserFromCloud,
  isPrimaryAdminEmail,
  signUpLocal,
  loadProfileLocal,
  signOutLocal,
  changePassword,
  isSessionExpired,
  type LocalAuthUser,
  type LocalProfile,
  type MultiSchoolSignUpOptions,
} from "../lib/localAuth";
import {
  isSupabaseEnvConfigured,
  signInSupabase,
  fetchSupabaseProfile,
  signOutSupabase,
  signUpSupabase,
} from "../lib/supabaseAuth";

// Keep same export names so Login/Signup/ProtectedRoute don't need to change
interface AuthContextType {
  user: LocalAuthUser | null;
  profile: LocalProfile | null;
  actor: Actor | null;
  loading: boolean;
  dbInitError: string | null;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    schoolName: string,
    multiSchool?: MultiSchoolSignUpOptions,
  ) => Promise<{
    error: Error | null;
    pendingApproval?: boolean | undefined;
    emailVerificationRequired?: boolean | undefined;
    schoolId?: string | undefined;
  }>;
  signOut: () => Promise<void>;
  changePassword: (
    email: string,
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({
  children,
  dbInitPromise,
}: {
  children: ReactNode;
  dbInitPromise?: Promise<SafeDbOpenResult | void>;
}) {
  const [user, setUser] = useState<LocalAuthUser | null>(null);
  const [profile, setProfile] = useState<LocalProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [dbInitError, setDbInitError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        if (dbInitPromise) {
          const INIT_TIMED_OUT = Symbol("db-init-timeout");
          try {
            const initResult = await Promise.race([
              dbInitPromise,
              new Promise<typeof INIT_TIMED_OUT>((resolve) =>
                setTimeout(() => resolve(INIT_TIMED_OUT), DB_INIT_TIMEOUT_MS),
              ),
            ]);
            if (!cancelled) {
              if (initResult === INIT_TIMED_OUT) {
                setDbInitError("ডাটাবেস চালু হতে অতিরিক্ত সময় নিচ্ছে");
              } else if (
                initResult &&
                typeof initResult === "object" &&
                "ok" in initResult &&
                initResult.ok === false
              ) {
                setDbInitError(
                  initResult.error || "ডাটাবেস চালু করতে সমস্যা হয়েছে",
                );
              }
            }
          } catch (err) {
            if (!cancelled) {
              setDbInitError(
                err instanceof Error ? err.message : "ডাটাবেস ত্রুটি",
              );
            }
          }
        }
        // Ensure persistent storage is requested (IndexedDB stays under pressure)
        try {
          if (navigator.storage?.persist) {
            const already = await navigator.storage.persisted();
            if (!already) await navigator.storage.persist();
          }
        } catch (persistErr) {
          reportError(persistErr, "AuthContext.storagePersist");
        }

        // One-time cleanup: remove legacy Supabase keys (local lite mode — no email verification, no external DB)
        try {
          Object.keys(localStorage).forEach((k) => {
            if (
              k.startsWith("sb-") ||
              k.includes("supabase") ||
              k.startsWith("supabase-") ||
              k === "supabase.auth.token"
            ) {
              localStorage.removeItem(k);
            }
          });
        } catch (cleanupErr) {
          reportError(cleanupErr, "AuthContext.legacyCleanup");
        }

        const session = getStoredSession();
        if (!session) {
          if (!cancelled) {
            setUser(null);
            setProfile(null);
            setLoading(false);
          }
          return;
        }

        // Session expired (7-day max age) → clear
        if (isSessionExpired(session)) {
          clearStoredSession();
          if (!cancelled) {
            setUser(null);
            setProfile(null);
            setLoading(false);
          }
          return;
        }

        // Validate session with a bounded timeout so IndexedDB hangs never freeze loading UI
        const TIMED_OUT = Symbol("timeout");
        const prof = await Promise.race([
          loadProfileLocal(session.id, session.lastAuth),
          new Promise<typeof TIMED_OUT>((resolve) =>
            setTimeout(() => resolve(TIMED_OUT), DB_INIT_TIMEOUT_MS),
          ),
        ]);
        if (prof === TIMED_OUT) {
          console.warn(
            "[LocalAuth] Profile load timed out — failing closed without fallback role",
          );
          if (!cancelled) {
            setUser(null);
            setProfile(null);
            setDbInitError("ব্যবহারকারীর প্রোফাইল লোড হতে অতিরিক্ত সময় নিচ্ছে");
          }
        } else if (!prof) {
          // Session stale (user deleted or password changed) → clear
          clearStoredSession();
          if (!cancelled) {
            setUser(null);
            setProfile(null);
          }
        } else {
          if (!cancelled) {
            setUser(session);
            setProfile(prof);
          }
        }
      } catch (e) {
        console.error("[LocalAuth] init error:", e);
        if (!cancelled) {
          setUser(null);
          setProfile(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void init();

    // Listen for storage changes (multi-tab sync)
    const onStorage = (e: StorageEvent) => {
      if (e.key === "bejkhonda-session") {
        const sess = getStoredSession();
        if (!sess || isSessionExpired(sess)) {
          if (sess) clearStoredSession();
          setUser(null);
          setProfile(null);
        } else {
          void loadProfileLocal(sess.id, sess.lastAuth)
            .then((p) => {
              if (cancelled) return;
              if (!p) {
                clearStoredSession();
                setUser(null);
                setProfile(null);
              } else {
                setUser(sess);
                setProfile(p);
              }
            })
            .catch((err: unknown) => {
              reportError(err, "AuthContext.storageSync");
            });
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
    };
  }, [dbInitPromise]);

  async function signIn(email: string, password: string) {
    setLoading(true);
    try {
      try {
        const { user: u, profile: p } = await signInLocal(email, password);
        setUser(u);
        setProfile(p);
        setStoredSession(u);
        // Best-effort cloud auth acquisition so outbox mutations sync with a valid Supabase JWT.
        // Never blocks or fails local offline-first login if the network or Supabase is unreachable.
        if (
          isSupabaseEnvConfigured() &&
          (typeof navigator === "undefined" || navigator.onLine)
        ) {
          const cloudRes = await signInSupabase(email, password);
          if (cloudRes.ok && cloudRes.session) {
            const cloudProfile = await fetchSupabaseProfile(cloudRes.session);
            if (cloudProfile) {
              const isPrimary = isPrimaryAdminEmail(cloudProfile.email);
              const { user: freshU, profile: freshP } =
                await hydrateLocalUserFromCloud({
                  id: cloudProfile.id,
                  email: cloudProfile.email,
                  password,
                  fullName:
                    cloudProfile.full_name ||
                    (isPrimary ? "ইউসুফ আলী" : p.full_name),
                  role: cloudProfile.role,
                  approved: cloudProfile.approved || isPrimary,
                  assignedClassIds:
                    cloudProfile.role === "admin" || isPrimary
                      ? "all"
                      : cloudProfile.assigned_class_ids,
                  ...(cloudProfile.custom_privileges !== undefined &&
                  cloudProfile.custom_privileges !== null
                    ? { customPrivileges: cloudProfile.custom_privileges }
                    : {}),
                  schoolId:
                    cloudProfile.school_id ||
                    (isPrimary ? "__central__" : "school"),
                });
              setUser(freshU);
              setProfile(freshP);
              setStoredSession(freshU);
            }
          } else if (!cloudRes.ok && cloudRes.status === 400) {
            // Pre-existing local-only user: transparently provision their Supabase Auth account.
            await signUpSupabase(email, password, p.full_name, "", {
              schoolId: p.school_id,
              schoolMode:
                p.school_id && p.school_id !== "school" ? "create" : "join",
            });
          }
        }
        return { error: null };
      } catch (localErr) {
        // Cross-device & post-update recovery: if local login fails (new device, cleared cache,
        // or stale unapproved local record), verify against Supabase and hydrate locally.
        if (
          isSupabaseEnvConfigured() &&
          (typeof navigator === "undefined" || navigator.onLine)
        ) {
          const cloudRes = await signInSupabase(email, password);
          if (cloudRes.ok && cloudRes.session) {
            const cloudProfile = await fetchSupabaseProfile(cloudRes.session);
            const isPrimary = isPrimaryAdminEmail(email);
            const approved = cloudProfile ? cloudProfile.approved : isPrimary;
            if (!approved && !isPrimary) {
              return {
                error: new Error(
                  "আপনার অ্যাকাউন্ট এখনো অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে। অনুমোদনের পর লগইন করুন।",
                ),
              };
            }
            const { user: u, profile: p } = await hydrateLocalUserFromCloud({
              id: cloudProfile?.id ?? cloudRes.session.userId,
              email: cloudProfile?.email ?? email,
              password,
              fullName:
                cloudProfile?.full_name ??
                (isPrimary ? "ইউসুফ আলী" : email.split("@")[0] || "শিক্ষক"),
              role: cloudProfile?.role ?? (isPrimary ? "admin" : "teacher"),
              approved: true,
              assignedClassIds:
                cloudProfile?.role === "admin" ||
                cloudProfile?.role === "head_teacher" ||
                isPrimary
                  ? "all"
                  : (cloudProfile?.assigned_class_ids ?? []),
              ...(cloudProfile?.custom_privileges !== undefined &&
              cloudProfile.custom_privileges !== null
                ? { customPrivileges: cloudProfile.custom_privileges }
                : {}),
              schoolId:
                cloudProfile?.school_id ??
                (isPrimary ? "__central__" : "school"),
            });
            setUser(u);
            setProfile(p);
            setStoredSession(u);
            return { error: null };
          }
          if (cloudRes.reason) {
            if (
              cloudRes.reason === "email_not_confirmed" ||
              /confirm/i.test(cloudRes.reason)
            ) {
              throw new Error(
                "আপনার ইমেইল এখনো ভেরিফাই হয়নি। ইমেইল ইনবক্সের লিংক ক্লিক করুন অথবা অ্যাডমিনের মাধ্যমে অ্যাকাউন্ট অনুমোদন করান।",
              );
            }
            if (cloudRes.reason === "network_error") {
              throw new Error(
                "ইন্টারনেট সংযোগ না থাকায় নতুন ডিভাইসে লগইন যাচাই করা যায়নি। অনলাইনে এসে আবার চেষ্টা করুন।",
              );
            }
          }
        }
        throw localErr;
      }
    } catch (e) {
      const err = e as Error;
      return { error: err };
    } finally {
      setLoading(false);
    }
  }

  async function signUp(
    email: string,
    password: string,
    fullName: string,
    schoolName: string,
    multiSchool?: MultiSchoolSignUpOptions,
  ) {
    setLoading(true);
    try {
      const cloudOnline =
        isSupabaseEnvConfigured() &&
        (typeof navigator === "undefined" || navigator.onLine);
      const effectiveMultiSchool: MultiSchoolSignUpOptions | undefined =
        multiSchool
          ? {
              ...multiSchool,
              allowCloudSchoolCode:
                multiSchool.allowCloudSchoolCode ?? cloudOnline,
            }
          : undefined;

      const {
        user: u,
        profile: p,
        pendingApproval,
      } = await signUpLocal(
        email,
        password,
        fullName,
        schoolName,
        undefined,
        effectiveMultiSchool,
      );
      let finalProfile = p;
      let finalPending = pendingApproval;
      let emailVerificationRequired = false;

      if (cloudOnline) {
        const cloudRes = await signUpSupabase(
          email,
          password,
          fullName,
          schoolName,
          {
            schoolId: p.school_id,
            schoolMode:
              multiSchool?.mode === "create_school" ? "create" : "join",
            upazila: multiSchool?.upazila,
            district: multiSchool?.district,
          },
        );
        if (
          !cloudRes.ok &&
          cloudRes.reason !== "confirmation_required" &&
          cloudRes.reason !== "unconfigured" &&
          cloudRes.reason !== "network_error"
        ) {
          await db.users.delete(u.id).catch(() => undefined);
          return {
            error: new Error(
              cloudRes.reason === "over_email_send_rate_limit"
                ? "অনেকবার চেষ্টা করা হয়েছে — কিছুক্ষণ পর আবার চেষ্টা করুন।"
                : `ক্লাউড নিবন্ধন ব্যর্থ হয়েছে (${cloudRes.reason ?? "ত্রুটি"})। আবার চেষ্টা করুন।`,
            ),
          };
        }
        if (!cloudRes.ok && cloudRes.reason === "confirmation_required") {
          emailVerificationRequired = true;
        }
        if (cloudRes.ok && cloudRes.session) {
          const cloudProfile = await fetchSupabaseProfile(
            cloudRes.session,
          ).catch(() => null);
          if (cloudProfile) {
            const alignedApproved = Boolean(cloudProfile.approved);
            const alignedRole = cloudProfile.role;
            const alignedClasses =
              alignedRole === "admin" || alignedRole === "head_teacher"
                ? ("all" as const)
                : cloudProfile.assigned_class_ids;
            finalPending = !alignedApproved;
            finalProfile = {
              ...p,
              school_id: cloudProfile.school_id || p.school_id,
              role: alignedRole,
              approved: alignedApproved,
              assignedClassIds: alignedClasses,
            };
            await db.users
              .update(u.id, {
                schoolId: finalProfile.school_id,
                role: alignedRole,
                approved: alignedApproved,
                assignedClassIds: alignedClasses,
              })
              .catch(() => undefined);
          }
        }
      }
      if (!finalPending && !emailVerificationRequired) {
        setUser(u);
        setProfile(finalProfile);
        setStoredSession(u);
      }
      return {
        error: null,
        pendingApproval: finalPending,
        emailVerificationRequired,
        schoolId: finalProfile.school_id,
      };
    } catch (e) {
      const err = e as Error;
      return { error: err };
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    await signOutLocal();
    await signOutSupabase();
    setUser(null);
    setProfile(null);
  }

  async function changePasswordWrapper(
    email: string,
    currentPassword: string,
    newPassword: string,
  ) {
    await changePassword(email, currentPassword, newPassword);
    await signOutSupabase();
    setUser(null);
    setProfile(null);
  }

  useEffect(() => {
    const activeSchoolId = profile?.school_id?.trim();
    if (!activeSchoolId) return;
    void ensureSchoolCoreDefaults(activeSchoolId).catch((err: unknown) => {
      reportError(err, "AuthContext.ensureSchoolCoreDefaults");
    });
  }, [profile?.school_id]);

  const actor = useMemo(() => deriveActorFromVerifiedUser(profile), [profile]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        actor,
        loading,
        dbInitError,
        signIn,
        signUp,
        signOut,
        changePassword: changePasswordWrapper,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}

export function useOptionalAuth(): AuthContextType | undefined {
  return useContext(AuthContext);
}

// Re-export types for convenience
export type { LocalAuthUser as User, LocalProfile };
