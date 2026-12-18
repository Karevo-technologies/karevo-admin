"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  api,
  refreshSession,
  setAccessToken,
  setSessionLostHandler,
  type AdminAuthResponse,
  type AdminChallengeResponse,
  type AdminView,
} from "@/lib/api";

export type AdminUser = AdminView;

interface AuthContextValue {
  user: AdminUser | null;
  isAuthenticated: boolean;
  /** True while the saved session (refresh cookie) is being restored on load. */
  initializing: boolean;
  /** Step 1: email + password. Always returns an MFA challenge. Throws ApiError. */
  login: (email: string, password: string) => Promise<AdminChallengeResponse>;
  /** Step 2: authenticator code. Throws ApiError. */
  verifyCode: (challengeToken: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    setSessionLostHandler(() => setUser(null));
    let cancelled = false;
    refreshSession().then((session) => {
      if (cancelled) return;
      if (session) setUser(session.admin);
      setInitializing(false);
    });
    return () => {
      cancelled = true;
      setSessionLostHandler(null);
    };
  }, []);

  const login = useCallback(
    (email: string, password: string) =>
      api<AdminChallengeResponse>("/admin/auth/login", { method: "POST", body: { email, password }, noRetry: true }),
    [],
  );

  const verifyCode = useCallback(async (challengeToken: string, code: string) => {
    const res = await api<AdminAuthResponse>("/admin/auth/2fa/verify", {
      method: "POST",
      body: { challengeToken, code },
      noRetry: true,
    });
    setAccessToken(res.accessToken);
    setUser(res.admin);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/admin/auth/logout", { method: "POST", noRetry: true });
    } catch {
      /* signing out locally regardless */
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, initializing, login, verifyCode, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
