import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { api, setAuthReady, setToken, setUnauthorizedHandler } from "./api";
import { secure } from "./storage";
import type { User } from "./types";

const TOKEN_KEY = "mosaic-token";

type AuthValue = {
  ready: boolean; // false until the stored token has been checked
  user: User | null;
  requestCode: (email: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** The name other members see (instead of your email). */
  setName: (name: string) => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const clear = useCallback(async () => {
    setToken(null);
    setUser(null);
    qc.clear();
    await secure.remove(TOKEN_KEY);
  }, [qc]);

  useEffect(() => {
    setUnauthorizedHandler(() => void clear());
    (async () => {
      const stored = await secure.get(TOKEN_KEY);
      if (stored) setToken(stored);
      setAuthReady();
      if (stored) {
        try {
          setUser(await api<User>("GET", "/me"));
        } catch {
          // Offline: keep the token and try again later. Expired: the 401 handler clears it.
        }
      }
      setReady(true);
    })();
  }, [clear]);

  const value = useMemo<AuthValue>(
    () => ({
      ready,
      user,
      requestCode: (email) => api("POST", "/auth/otp/request", { body: { email } }),
      verifyCode: async (email, code) => {
        const res = await api<{ access_token: string; user: User }>("POST", "/auth/otp/verify", {
          body: { email, code },
        });
        setToken(res.access_token);
        await secure.set(TOKEN_KEY, res.access_token);
        setUser(res.user);
      },
      signOut: clear,
      setName: async (name) => setUser(await api<User>("PATCH", "/me", { body: { name: name.trim() } })),
      deleteAccount: async () => {
        await api("DELETE", "/me");
        await clear();
      },
    }),
    [ready, user, clear],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** For screens that need an account: sends signed-out visitors to sign in. */
/** Sends signed-out visitors to sign in. `next`: where to come back to afterwards (e.g. an invite link). */
export function useRequireAuth(next?: string) {
  const { ready, user } = useAuth();
  useEffect(() => {
    if (ready && !user) router.replace(next ? { pathname: "/sign-in", params: { next } } : "/sign-in");
  }, [ready, user, next]);
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
