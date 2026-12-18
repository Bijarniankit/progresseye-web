"use client";

import { QueryClientContext } from "@tanstack/react-query";
import * as React from "react";
import {
  ApiProblemError,
  configureApiAuthHooks,
  customFetchInstance,
  type RefreshAttemptResult,
  setInMemoryAccessToken,
} from "@/lib/api/client";
import {
  authControllerLogout,
  authControllerLogoutAll,
  authControllerRefresh,
} from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import type { LoginResponseDto } from "@/lib/api/generated/model";
import {
  broadcastLogout,
  type CoordinatedRefreshOutcome,
  coordinatedRefresh,
  registerExternalSessionLossHandler,
} from "@/lib/auth/refresh-lock";
import { TENANT_SLUG_COOKIE } from "@/lib/auth/tenant-slug";

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  isTwoFactorEnabled?: boolean;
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
  sessionSchoolSlug: string | null;
  pendingState: PendingAuthState | null;
  refreshError: string | null;
  authNotice: string | null;
  clearRefreshError: () => void;
  setAuthNotice: (notice: string | null) => void;
  applyLoginResponse: (dto: LoginResponseDto, schoolSlug?: string) => LoginOutcome;
  clearPendingState: () => void;
  refreshSession: () => Promise<RefreshAttemptResult>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

// Decodes the JWT payload for UI routing only (unverified; the server remains the authority).
function readScopeFromTemporaryToken(temporaryToken?: string): string | undefined {
  if (!temporaryToken) return undefined;
  const parts = temporaryToken.split(".");
  if (parts.length !== 3 || !parts[1]) return undefined;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { scope?: unknown };
    return typeof payload.scope === "string" ? payload.scope : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Normalizes Orval's flat `LoginResponseDto` into a strict discriminated union.
 * Explicit server `scope` (response body or JWT claim) takes precedence over boolean flags;
 * `requires2Fa` and `mustChangePassword` are used only when no explicit scope is present.
 */
export function normalizeLoginOutcome(dto: LoginResponseDto): LoginOutcome {
  const user: AuthUser = {
    id: dto.user.id,
    email: dto.user.email,
    firstName: dto.user.firstName,
    lastName: dto.user.lastName,
    roles: Array.isArray(dto.user.roles) ? dto.user.roles : [],
    isTwoFactorEnabled:
      typeof (dto.user as { isTwoFactorEnabled?: unknown }).isTwoFactorEnabled === "boolean"
        ? (dto.user as { isTwoFactorEnabled?: boolean }).isTwoFactorEnabled
        : undefined,
  };

  const explicitScope =
    (dto as { scope?: string }).scope ?? readScopeFromTemporaryToken(dto.temporaryToken);

  if (dto.temporaryToken) {
    if (explicitScope === "2fa_setup_pending" || explicitScope === "platform_2fa_setup_pending") {
      return {
        kind: "2fa_setup_pending",
        temporaryToken: dto.temporaryToken,
        user,
      };
    }
    if (explicitScope === "pwd_change_pending") {
      return {
        kind: "pwd_change_pending",
        temporaryToken: dto.temporaryToken,
        user,
      };
    }
    if (explicitScope === "2fa_pending" || explicitScope === "platform_2fa_pending") {
      return {
        kind: "2fa_pending",
        temporaryToken: dto.temporaryToken,
        user,
      };
    }
    if (!explicitScope) {
      if (dto.mustChangePassword) {
        return {
          kind: "pwd_change_pending",
          temporaryToken: dto.temporaryToken,
          user,
        };
      }
      if (dto.requires2Fa) {
        return {
          kind: "2fa_pending",
          temporaryToken: dto.temporaryToken,
          user,
        };
      }
    }
    if (!dto.accessToken) {
      return {
        kind: "2fa_setup_pending",
        temporaryToken: dto.temporaryToken,
        user,
      };
    }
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
    pathname.startsWith("/roles") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/platform")
  ) {
    return true;
  }
  return document.cookie
    .split(";")
    .some((cookie) => cookie.trim().startsWith(`${TENANT_SLUG_COOKIE}=`));
}

function readTenantSlugCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${TENANT_SLUG_COOKIE}=`));
  if (!match) return null;
  try {
    const val = decodeURIComponent(match.slice(TENANT_SLUG_COOKIE.length + 1)).trim();
    return val || null;
  } catch {
    return null;
  }
}

export function AuthProvider({
  children,
  autoRefresh,
}: {
  children: React.ReactNode;
  autoRefresh?: boolean;
}) {
  const queryClient = React.useContext(QueryClientContext);
  const [status, setStatus] = React.useState<AuthStatus>("loading");
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [sessionSchoolSlug, setSessionSchoolSlug] = React.useState<string | null>(null);
  const [pendingState, setPendingState] = React.useState<PendingAuthState | null>(null);
  const [refreshError, setRefreshError] = React.useState<string | null>(null);
  const [authNotice, setAuthNotice] = React.useState<string | null>(null);
  const authGenerationRef = React.useRef(0);

  const clearRefreshError = React.useCallback(() => {
    setRefreshError(null);
  }, []);

  const clearAuth = React.useCallback(
    (options?: { redirectToLogin?: boolean }) => {
      authGenerationRef.current += 1;
      setInMemoryAccessToken(null);
      setAccessToken(null);
      setSessionSchoolSlug(null);
      setUser(null);
      setPendingState(null);
      setRefreshError(null);
      setStatus("unauthenticated");
      queryClient?.clear();

      if (
        options?.redirectToLogin &&
        typeof window !== "undefined" &&
        (window.location.pathname.startsWith("/app") ||
          window.location.pathname.startsWith("/dashboard") ||
          window.location.pathname.startsWith("/roles") ||
          window.location.pathname.startsWith("/settings") ||
          window.location.pathname.startsWith("/platform"))
      ) {
        window.location.assign("/login");
      }
    },
    [queryClient],
  );

  const refreshSession = React.useCallback(async (): Promise<RefreshAttemptResult> => {
    const startGen = authGenerationRef.current;
    try {
      const outcome = await coordinatedRefresh(async (): Promise<CoordinatedRefreshOutcome> => {
        try {
          const dto = await authControllerRefresh({});
          if (!dto.accessToken) {
            return { kind: "session_lost" };
          }
          return {
            kind: "success",
            result: {
              accessToken: dto.accessToken,
              expiresIn: dto.expiresIn,
              receivedAt: Date.now(),
            },
          };
        } catch (error) {
          if (error instanceof ApiProblemError && error.status === 401) {
            return { kind: "session_lost" };
          }
          return { kind: "transient_failure", error };
        }
      });

      if (outcome.kind === "session_lost") {
        if (startGen === authGenerationRef.current) {
          clearAuth({ redirectToLogin: true });
        }
        return { kind: "session_lost" };
      }

      if (startGen !== authGenerationRef.current) {
        return { kind: "transient_failure" };
      }

      if (outcome.kind === "transient_failure") {
        setRefreshError("Could not refresh your session right now. Please try again.");
        setStatus((prev) => (prev === "loading" ? "unauthenticated" : prev));
        return { kind: "transient_failure", error: outcome.error };
      }

      const { result } = outcome;
      setRefreshError(null);
      setInMemoryAccessToken(result.accessToken);
      setAccessToken(result.accessToken);
      setSessionSchoolSlug((prev) => prev ?? readTenantSlugCookie());
      const me = await customFetchInstance<Partial<AuthUser>>({
        url: "/api/v1/auth/me",
        method: "GET",
      }).catch(() => null);
      if (startGen !== authGenerationRef.current) {
        return { kind: "transient_failure" };
      }
      if (me?.id && me.email) {
        setUser({
          id: me.id,
          email: me.email,
          firstName: me.firstName ?? "",
          lastName: me.lastName ?? "",
          roles: Array.isArray(me.roles) ? me.roles : [],
          isTwoFactorEnabled:
            typeof me.isTwoFactorEnabled === "boolean" ? me.isTwoFactorEnabled : undefined,
        });
      }
      setPendingState(null);
      setStatus("authenticated");
      return { kind: "success", accessToken: result.accessToken };
    } catch (error) {
      if (startGen === authGenerationRef.current) {
        setRefreshError("Could not refresh your session right now. Please try again.");
        setStatus((prev) => (prev === "loading" ? "unauthenticated" : prev));
      }
      return { kind: "transient_failure", error };
    }
  }, [clearAuth]);

  const applyLoginResponse = React.useCallback(
    (dto: LoginResponseDto, schoolSlug?: string): LoginOutcome => {
      authGenerationRef.current += 1;
      setRefreshError(null);
      setAuthNotice(null);
      const outcome = normalizeLoginOutcome(dto);
      if (outcome.kind === "authenticated") {
        setInMemoryAccessToken(outcome.accessToken);
        setAccessToken(outcome.accessToken);
        if (schoolSlug?.trim()) {
          setSessionSchoolSlug(schoolSlug.trim().toLowerCase());
        }
        setUser(outcome.user);
        setPendingState(null);
        setStatus("authenticated");
      } else {
        setInMemoryAccessToken(null);
        setAccessToken(null);
        setSessionSchoolSlug(null);
        setUser(null);
        setPendingState(outcome);
        setStatus("pending");
      }
      return outcome;
    },
    [],
  );

  const clearPendingState = React.useCallback(() => {
    setPendingState(null);
    setStatus("unauthenticated");
  }, []);

  const refreshUser = React.useCallback(async () => {
    const startGen = authGenerationRef.current;
    const me = await customFetchInstance<Partial<AuthUser>>({
      url: "/api/v1/auth/me",
      method: "GET",
    }).catch(() => null);
    if (startGen !== authGenerationRef.current || !me?.id || !me.email) {
      return;
    }
    setUser({
      id: me.id,
      email: me.email,
      firstName: me.firstName ?? "",
      lastName: me.lastName ?? "",
      roles: Array.isArray(me.roles) ? me.roles : [],
      isTwoFactorEnabled:
        typeof me.isTwoFactorEnabled === "boolean" ? me.isTwoFactorEnabled : undefined,
    });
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

  const logoutAll = React.useCallback(async () => {
    try {
      await authControllerLogoutAll();
    } finally {
      broadcastLogout();
      clearAuth({ redirectToLogin: true });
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
      setStatus((prev) => (prev === "loading" ? "unauthenticated" : prev));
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
      sessionSchoolSlug,
      pendingState,
      refreshError,
      authNotice,
      clearRefreshError,
      setAuthNotice,
      applyLoginResponse,
      clearPendingState,
      refreshSession,
      refreshUser,
      logout,
      logoutAll,
    }),
    [
      status,
      user,
      accessToken,
      sessionSchoolSlug,
      pendingState,
      refreshError,
      authNotice,
      clearRefreshError,
      applyLoginResponse,
      clearPendingState,
      refreshSession,
      refreshUser,
      logout,
      logoutAll,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      {refreshError ? (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/10 text-destructive flex items-center justify-between gap-4 border-b px-4 py-2 text-sm"
        >
          <span>{refreshError}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshSession()}
              className="underline underline-offset-4"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={clearRefreshError}
              className="text-muted-foreground underline underline-offset-4"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
