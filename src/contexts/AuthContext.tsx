import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  getStoredSession,
  setStoredSession,
  clearStoredSession,
  signInLocal,
  signUpLocal,
  loadProfileLocal,
  signOutLocal,
  changePassword,
  isSessionExpired,
  type LocalAuthUser,
  type LocalProfile,
} from "../lib/localAuth";
import { sanitizeReturnUrl } from "../lib/navigation";

// Keep same export names so Login/Signup/ProtectedRoute don't need to change
interface AuthContextType {
  user: LocalAuthUser | null;
  profile: LocalProfile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    schoolName: string,
  ) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  changePassword: (
    email: string,
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<LocalAuthUser | null>(null);
  const [profile, setProfile] = useState<LocalProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();

  /** Return-to target preserved by ProtectedRoute (state.from or ?returnTo=), sanitized. */
  const returnTo = (() => {
    const fromState = location.state?.from as string | undefined;
    if (fromState) return sanitizeReturnUrl(fromState);
    const q = new URLSearchParams(location.search);
    return sanitizeReturnUrl(q.get("returnTo"));
  })();

  const goReturnTo = () => {
    navigate(returnTo, { replace: true });
  };

  useEffect(() => {
    const cancelled = false;

    async function init() {
      try {
        // Ensure persistent storage is requested (IndexedDB stays under pressure)
        try {
          if (navigator.storage?.persist) {
            const already = await navigator.storage.persisted();
            if (!already) await navigator.storage.persist();
          }
        } catch {
          // non-fatal: persist is best-effort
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
        } catch {
          // non-fatal: cleanup is best-effort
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

        // Validate session: user must still exist in DB and session must not be invalidated by password change
        const prof = await loadProfileLocal(session.id, session.lastAuth);
        if (!prof) {
          // Session stale (user deleted) → clear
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

    init();

    // Listen for storage changes (multi-tab sync)
    const onStorage = (e: StorageEvent) => {
      if (e.key === "bejkhonda-session") {
        const sess = getStoredSession();
        if (!sess) {
          setUser(null);
          setProfile(null);
        } else {
          loadProfileLocal(sess.id, sess.lastAuth).then((p) => {
            if (!p) {
              clearStoredSession();
              setUser(null);
              setProfile(null);
            } else {
              setUser(sess);
              setProfile(p);
            }
          });
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  async function signIn(email: string, password: string) {
    setLoading(true);
    try {
      const { user: u, profile: p } = await signInLocal(email, password);
      setUser(u);
      setProfile(p);
      setStoredSession(u);
      goReturnTo();
      return { error: null };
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
  ) {
    setLoading(true);
    try {
      const { user: u, profile: p } = await signUpLocal(
        email,
        password,
        fullName,
        schoolName,
      );
      setUser(u);
      setProfile(p);
      setStoredSession(u);
      goReturnTo();
      return { error: null };
    } catch (e) {
      const err = e as Error;
      return { error: err };
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    await signOutLocal();
    setUser(null);
    setProfile(null);
  }

  async function changePasswordWrapper(
    email: string,
    currentPassword: string,
    newPassword: string,
  ) {
    await changePassword(email, currentPassword, newPassword);
    setUser(null);
    setProfile(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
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

// Re-export types for convenience
export type { LocalAuthUser as User, LocalProfile };
