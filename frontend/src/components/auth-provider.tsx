"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  apiFetch,
  refreshSession,
  setAccessToken,
  type SafeUser,
} from "@/lib/api";

type AuthStatus = "loading" | "authenticated" | "guest";

type LoginInput = {
  email: string;
  password: string;
};

type LoginResponse = {
  accessToken: string;
  user: SafeUser;
};

type AuthContextValue = {
  user: SafeUser | null;
  status: AuthStatus;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(
  null
);

export function AuthProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const session = await refreshSession();

      if (cancelled) {
        return;
      }

      if (session) {
        setUser(session.user);
        setStatus("authenticated");
      } else {
        setUser(null);
        setStatus("guest");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const result = await apiFetch<LoginResponse>("/auth/login", {
      method: "POST",
      body: input,
      anonymous: true,
      skipAuthRefresh: true,
    });

    setAccessToken(result.accessToken);
    setUser(result.user);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch<void>("/auth/logout", {
        method: "POST",
        anonymous: true,
        skipAuthRefresh: true,
      });
    } catch {
      // Clear the local session even if the server-side logout fails.
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus("guest");
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const result = await apiFetch<{ user: SafeUser }>("/auth/me");
    setUser(result.user);
    setStatus("authenticated");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      logout,
      refreshUser,
    }),
    [user, status, login, logout, refreshUser]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
