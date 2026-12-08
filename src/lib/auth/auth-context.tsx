"use client";

import * as React from "react";
import {
  configureApiAuthHooks,
  customFetchInstance,
  setInMemoryAccessToken,
} from "@/lib/api/client";
import {
  authControllerLogout,
  authControllerRefresh,
} from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import type { LoginResponseDto } from "@/lib/api/generated/model";
import {
  broadcastLogout,
  coordinatedRefresh,
  registerExternalSessionLossHandler,
  type SharedRefreshResult,
} from "@/lib/auth/refresh-lock";
import { TENANT_SLUG_COOKIE } from "@/lib/auth/tenant-slug";

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
}

export type PendingAuthState =
  | { kind: "2fa_pending"; temporaryToken: string; user: AuthUser }
  | { kind: "2fa_setup_pending"; temporaryToken: string; user: AuthUser }
  | { kind: "pwd_change_pending"; temporaryToken: string; user: AuthUser };

export type LoginOutcome =
  | {
      kind: "authenticated";
      accessToken: string;
      expiresIn: number;
      user: AuthUser;
    }
  | PendingAuthState;

export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "pending";

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  pendingState: PendingAuthState | null;
  applyLoginResponse: (dto: LoginResponseDto) => LoginOutcome;
  clearPendingState: () => void;
  refreshSession: () => Promise<string | null>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

/**
 * Normalizes Orval's flat `LoginResponseDto` into a strict discriminated union.
 */
export function normalizeLoginOutcome(dto: LoginResponseDto): LoginOutcome {
  const user: AuthUser = {
    id: dto.user.id,
    email: dto.user.email,
    firstName: dto.user.firstName,
    lastName: dto.user.lastName,
    roles: Array.isArray(dto.user.roles) ? dto.user.roles : [],
  };

  if (dto.requires2Fa && dto.temporaryToken) {
    return {
      kind: "2fa_pending",
      temporaryToken: dto.temporaryToken,
      user,
    };
  }

  if (dto.mustChangePassword && dto.temporaryToken) {
    return {
      kind: "pwd_change_pending",
      temporaryToken: dto.temporaryToken,
      user,
    };
  }

  if (dto.temporaryToken && !dto.accessToken) {
    return {
      kind: "2fa_setup_pending",
      temporaryToken: dto.temporaryToken,
      user,
    };
  }

  if (!dto.accessToken) {
    throw new Error("Login response did not contain an accessToken or temporaryToken.");
  }

  return {
    kind: "authenticated",
    accessToken: dto.accessToken,
    expiresIn: dto.expiresIn,
    user,
  };
}

function shouldAutoRefreshSession(): boolean {
  if (typeof window === "undefined") return false;
  const pathname = window.location.pathname;
  if (
    pathname.startsWith("/app") ||
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/platform")
  ) {
    return true;
  }
  return document.cookie
    .split(";")
    .some((cookie) => cookie.trim().startsWith(`${TENANT_SLUG_COOKIE}=`));
}

export function AuthProvider({
  children,
  autoRefresh,
}: {
  children: React.ReactNode;
  autoRefresh?: boolean;
}) {
  const [status, setStatus] = React.useState<AuthStatus>("loading");
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [pendingState, setPendingState] = React.useState<PendingAuthState | null>(null);
  const authGenerationRef = React.useRef(0);

  const clearAuth = React.useCallback((options?: { redirectToLogin?: boolean }) => {
    authGenerationRef.current += 1;
    setInMemoryAccessToken(null);
    setAccessToken(null);
    setUser(null);
    setPendingState(null);
    setStatus("unauthenticated");

    if (
      options?.redirectToLogin &&
      typeof window !== "undefined" &&
      (window.location.pathname.startsWith("/app") ||
        window.location.pathname.startsWith("/dashboard") ||
        window.location.pathname.startsWith("/platform"))
    ) {
      window.location.assign("/login");
    }
  }, []);

  const refreshSession = React.useCallback(async (): Promise<string | null> => {
    const startGen = authGenerationRef.current;
    try {
      const result = await coordinatedRefresh(async (): Promise<SharedRefreshResult | null> => {
        try {
          const dto = await authControllerRefresh({});
          if (!dto.accessToken) return null;
          return {
            accessToken: dto.accessToken,
            expiresIn: dto.expiresIn,
            receivedAt: Date.now(),
          };
        } catch {
          return null;
        }
      });

      if (startGen !== authGenerationRef.current) {
        return null;
      }

      if (!result) {
        clearAuth({ redirectToLogin: true });
        return null;
      }

      setInMemoryAccessToken(result.accessToken);
      setAccessToken(result.accessToken);
      const me = await customFetchInstance<Partial<AuthUser>>({
        url: "/api/v1/auth/me",
        method: "GET",
      }).catch(() => null);
      if (startGen !== authGenerationRef.current) {
        return null;
      }
      setUser(
        me?.id && me.email
          ? {
              id: me.id,
              email: me.email,
              firstName: me.firstName ?? "",
              lastName: me.lastName ?? "",
              roles: Array.isArray(me.roles) ? me.roles : [],
            }
          : null,
      );
      setPendingState(null);
      setStatus("authenticated");
      return result.accessToken;
    } catch {
      if (startGen === authGenerationRef.current) {
        clearAuth({ redirectToLogin: true });
      }
      return null;
    }
  }, [clearAuth]);

  const applyLoginResponse = React.useCallback((dto: LoginResponseDto): LoginOutcome => {
    authGenerationRef.current += 1;
    const outcome = normalizeLoginOutcome(dto);
    if (outcome.kind === "authenticated") {
      setInMemoryAccessToken(outcome.accessToken);
      setAccessToken(outcome.accessToken);
      setUser(outcome.user);
      setPendingState(null);
      setStatus("authenticated");
    } else {
      setInMemoryAccessToken(null);
      setAccessToken(null);
      setUser(null);
      setPendingState(outcome);
      setStatus("pending");
    }
    return outcome;
  }, []);

  const clearPendingState = React.useCallback(() => {
    setPendingState(null);
    setStatus("unauthenticated");
  }, []);

  const logout = React.useCallback(async () => {
    try {
      await authControllerLogout({});
    } catch {
      // Clear local auth state even if the network logout fails
    } finally {
      broadcastLogout();
      clearAuth();
    }
  }, [clearAuth]);

  React.useEffect(() => {
    const handleSessionLoss = () => clearAuth({ redirectToLogin: true });
    configureApiAuthHooks({
      onRefresh: refreshSession,
      onSessionLoss: handleSessionLoss,
    });
    registerExternalSessionLossHandler(handleSessionLoss);

    const runInitialRefresh = autoRefresh ?? shouldAutoRefreshSession();
    if (runInitialRefresh) {
      void refreshSession();
    } else {
      setStatus("unauthenticated");
    }

    return () => {
      configureApiAuthHooks({ onRefresh: null, onSessionLoss: null });
      registerExternalSessionLossHandler(null);
    };
  }, [autoRefresh, clearAuth, refreshSession]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      pendingState,
      applyLoginResponse,
      clearPendingState,
      refreshSession,
      logout,
    }),
    [
      status,
      user,
      accessToken,
      pendingState,
      applyLoginResponse,
      clearPendingState,
      refreshSession,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
