"use client";

import * as React from "react";
import {
  configurePlatformAuthHooks,
  getInMemoryPlatformToken,
  setInMemoryPlatformToken,
} from "@/lib/api/client";
import type {
  Platform2FaEnableResponseDto,
  Platform2FaVerifyResponseDto,
  Platform2FaVerifyResponseDtoUser,
  PlatformFirstLoginPasswordResponseDto,
  PlatformLoginResponseDto,
} from "@/lib/api/generated/model";

/**
 * Skew buffer deducted from server `expiresIn` (seconds) so tokens are treated as
 * expired 10 seconds early on the client.
 */
export const TOKEN_SKEW_BUFFER_MS = 10_000;

export function computeEffectiveExpiryMs(expiresInSeconds: number, nowMs = Date.now()): number {
  const effectiveWindowMs = Math.max(0, expiresInSeconds * 1000 - TOKEN_SKEW_BUFFER_MS);
  return nowMs + effectiveWindowMs;
}

export function formatRemainingCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function useExpiryCountdown(
  expiresAtMs: number | null,
  onExpired?: () => void,
): { secondsRemaining: number; isExpired: boolean } {
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const firedRef = React.useRef(false);
  const onExpiredRef = React.useRef(onExpired);
  onExpiredRef.current = onExpired;

  React.useEffect(() => {
    firedRef.current = false;
    if (expiresAtMs === null) {
      return;
    }

    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (current >= expiresAtMs && !firedRef.current) {
        firedRef.current = true;
        onExpiredRef.current?.();
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [expiresAtMs]);

  if (expiresAtMs === null) {
    return { secondsRemaining: 0, isExpired: false };
  }

  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  return {
    secondsRemaining: Math.ceil(remainingMs / 1000),
    isExpired: remainingMs <= 0,
  };
}

export type PlatformPendingState =
  | {
      kind: "platform_pwd_change_pending";
      temporaryToken: string;
      expiresIn: number;
      expiresAtMs: number;
    }
  | {
      kind: "platform_2fa_setup_pending";
      temporaryToken: string;
      expiresIn: number;
      expiresAtMs: number;
    }
  | {
      kind: "platform_2fa_pending";
      temporaryToken: string;
      expiresIn: number;
      expiresAtMs: number;
    };

export type PlatformAuthStatus =
  | "unauthenticated"
  | "pwd_change_pending"
  | "2fa_setup_pending"
  | "2fa_pending"
  | "authenticated";

export interface PlatformProvisionDraft {
  name: string;
  slug: string;
  planSlug: string;
}

export interface PlatformAuthContextValue {
  status: PlatformAuthStatus;
  user: Platform2FaVerifyResponseDtoUser | null;
  pendingState: PlatformPendingState | null;
  accessExpiresAtMs: number | null;
  authNotice: string | null;
  provisionDraft: PlatformProvisionDraft | null;
  setAuthNotice: (notice: string | null) => void;
  setProvisionDraft: (draft: PlatformProvisionDraft | null) => void;
  applyPlatformLoginResponse: (
    dto: PlatformLoginResponseDto | PlatformFirstLoginPasswordResponseDto,
    receivedAtMs?: number,
  ) => PlatformPendingState;
  completePlatform2Fa: (
    dto: Platform2FaVerifyResponseDto | Platform2FaEnableResponseDto,
    receivedAtMs?: number,
  ) => void;
  expirePlatformSession: (notice?: string) => void;
  signOutPlatform: (options?: { notice?: string }) => void;
  clearPendingState: () => void;
}

const PlatformAuthContext = React.createContext<PlatformAuthContextValue | null>(null);

export const DEFAULT_PLATFORM_EXPIRED_NOTICE =
  "Your platform administrator session expired. Sign in again to continue.";

export interface PlatformAuthInitialState {
  status?: PlatformAuthStatus;
  user?: Platform2FaVerifyResponseDtoUser | null;
  pendingState?: PlatformPendingState | null;
  accessExpiresAtMs?: number | null;
  authNotice?: string | null;
  provisionDraft?: PlatformProvisionDraft | null;
}

export function PlatformAuthProvider({
  children,
  initialState,
}: {
  children: React.ReactNode;
  initialState?: PlatformAuthInitialState;
}) {
  const effectiveInitialState = process.env.NODE_ENV !== "production" ? initialState : undefined;
  const [status, setStatus] = React.useState<PlatformAuthStatus>(
    effectiveInitialState?.status ?? "unauthenticated",
  );
  const [user, setUser] = React.useState<Platform2FaVerifyResponseDtoUser | null>(
    effectiveInitialState?.user ?? null,
  );
  const [pendingState, setPendingState] = React.useState<PlatformPendingState | null>(
    effectiveInitialState?.pendingState ?? null,
  );
  const [accessExpiresAtMs, setAccessExpiresAtMs] = React.useState<number | null>(
    effectiveInitialState?.accessExpiresAtMs ?? null,
  );
  const [authNotice, setAuthNotice] = React.useState<string | null>(
    effectiveInitialState?.authNotice ?? null,
  );
  const [provisionDraft, setProvisionDraft] = React.useState<PlatformProvisionDraft | null>(
    effectiveInitialState?.provisionDraft ?? null,
  );

  const expirePlatformSession = React.useCallback((notice?: string) => {
    setInMemoryPlatformToken(null);
    setUser(null);
    setPendingState(null);
    setAccessExpiresAtMs(null);
    setStatus("unauthenticated");
    setAuthNotice(notice ?? DEFAULT_PLATFORM_EXPIRED_NOTICE);
    // Non-sensitive provisionDraft stays in React memory across same-tab re-login without reload.
  }, []);

  const signOutPlatform = React.useCallback((options?: { notice?: string }) => {
    setInMemoryPlatformToken(null);
    setUser(null);
    setPendingState(null);
    setAccessExpiresAtMs(null);
    setProvisionDraft(null);
    setStatus("unauthenticated");
    setAuthNotice(options?.notice ?? null);
  }, []);

  React.useEffect(() => {
    configurePlatformAuthHooks({
      onPlatformSessionLoss: () => {
        expirePlatformSession(DEFAULT_PLATFORM_EXPIRED_NOTICE);
      },
    });
    return () => {
      configurePlatformAuthHooks({ onPlatformSessionLoss: null });
    };
  }, [expirePlatformSession]);

  const applyPlatformLoginResponse = React.useCallback(
    (
      dto: PlatformLoginResponseDto | PlatformFirstLoginPasswordResponseDto,
      receivedAtMs = Date.now(),
    ): PlatformPendingState => {
      setInMemoryPlatformToken(null);
      setUser(null);
      setAccessExpiresAtMs(null);
      setAuthNotice(null);

      const expiresAtMs = computeEffectiveExpiryMs(dto.expiresIn, receivedAtMs);
      const nextPending: PlatformPendingState = {
        kind: dto.scope,
        temporaryToken: dto.temporaryToken,
        expiresIn: dto.expiresIn,
        expiresAtMs,
      };
      setPendingState(nextPending);
      if (dto.scope === "platform_pwd_change_pending") {
        setStatus("pwd_change_pending");
      } else if (dto.scope === "platform_2fa_setup_pending") {
        setStatus("2fa_setup_pending");
      } else {
        setStatus("2fa_pending");
      }
      return nextPending;
    },
    [],
  );

  const completePlatform2Fa = React.useCallback(
    (
      dto: Platform2FaVerifyResponseDto | Platform2FaEnableResponseDto,
      receivedAtMs = Date.now(),
    ) => {
      setInMemoryPlatformToken(dto.accessToken);
      setPendingState(null);
      setUser(dto.user);
      setAccessExpiresAtMs(computeEffectiveExpiryMs(dto.expiresIn, receivedAtMs));
      setAuthNotice(null);
      setStatus("authenticated");
    },
    [],
  );

  const clearPendingState = React.useCallback(() => {
    setPendingState(null);
    if (!getInMemoryPlatformToken()) {
      setStatus("unauthenticated");
    }
  }, []);

  const value = React.useMemo<PlatformAuthContextValue>(
    () => ({
      status,
      user,
      pendingState,
      accessExpiresAtMs,
      authNotice,
      provisionDraft,
      setAuthNotice,
      setProvisionDraft,
      applyPlatformLoginResponse,
      completePlatform2Fa,
      expirePlatformSession,
      signOutPlatform,
      clearPendingState,
    }),
    [
      status,
      user,
      pendingState,
      accessExpiresAtMs,
      authNotice,
      provisionDraft,
      applyPlatformLoginResponse,
      completePlatform2Fa,
      expirePlatformSession,
      signOutPlatform,
      clearPendingState,
    ],
  );

  return <PlatformAuthContext.Provider value={value}>{children}</PlatformAuthContext.Provider>;
}

export function usePlatformAuth(): PlatformAuthContextValue {
  const ctx = React.useContext(PlatformAuthContext);
  if (!ctx) {
    throw new Error("usePlatformAuth must be used within a PlatformAuthProvider");
  }
  return ctx;
}
