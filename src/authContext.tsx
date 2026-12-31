import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import type { ExtensionId } from "./extensions";
import { TOKEN_KEY } from "./session";
import type { AuthUser } from "./types";


type AuthContextValue = {
  ready: boolean;
  needsSetup: boolean;
  user: AuthUser | null;
  token: string | null;
  error: string | null;
  hasExt: (id: ExtensionId) => boolean;
  isAdmin: boolean;
  login: (username: string, password: string) => Promise<void>;
  setupAdmin: (username: string, displayName: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: (next?: AuthUser) => void;
  refreshStatus: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const [error, setError] = useState<string | null>(null);

  const applySession = useCallback((nextToken: string, nextUser: AuthUser) => {
    sessionStorage.setItem(TOKEN_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setNeedsSetup(false);
    setError(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await api.authStatus(token);
        if (cancelled) return;
        setNeedsSetup(status.needs_setup);
        setUser(status.user);
        if (!status.user) {
          sessionStorage.removeItem(TOKEN_KEY);
          if (token) setToken(null);
        }
      } catch (e) {
        if (!cancelled) setError(String(e));
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!user) document.documentElement.dataset.theme = "light";
  }, [user]);

  const hasExt = useCallback(
    (id: ExtensionId) => Boolean(user?.enabled_extensions.includes(id)),
    [user]
  );

  const refreshStatus = useCallback(async () => {
    const status = await api.authStatus(token);
    setNeedsSetup(status.needs_setup);
    setUser(status.user);
    if (!status.user) {
      sessionStorage.removeItem(TOKEN_KEY);
      if (token) setToken(null);
    }
    setError(null);
  }, [token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      needsSetup,
      user,
      token,
      error,
      hasExt,
      isAdmin: user?.role === "admin",
      login: async (username, password) => {
        const result = await api.login(username, password);
        applySession(result.token, result.user);
      },
      setupAdmin: async (username, displayName, password) => {
        const result = await api.setupAdmin(username, displayName, password);
        applySession(result.token, result.user);
      },
      logout: async () => {
        if (token) {
          try {
            await api.logout(token);
          } catch {
            /* session is local; still clear UI */
          }
        }
        sessionStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
      },
      refreshUser: (next) => {
        if (next) setUser(next);
      },
      refreshStatus,
    }),
    [applySession, hasExt, needsSetup, ready, refreshStatus, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth ต้องอยู่ภายใต้ AuthProvider");
  return ctx;
}
