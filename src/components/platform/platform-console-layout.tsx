"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { PlatformShell } from "@/components/platform/platform-shell";
import {
  DEFAULT_PLATFORM_EXPIRED_NOTICE,
  useExpiryCountdown,
  usePlatformAuth,
} from "@/lib/platform/platform-auth-context";

export function PlatformConsoleLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { status, user, accessExpiresAtMs, expirePlatformSession, signOutPlatform } =
    usePlatformAuth();

  const handleAccessExpired = React.useCallback(() => {
    expirePlatformSession(DEFAULT_PLATFORM_EXPIRED_NOTICE);
    router.replace("/platform/login");
  }, [expirePlatformSession, router]);

  const { secondsRemaining } = useExpiryCountdown(
    status === "authenticated" ? accessExpiresAtMs : null,
    handleAccessExpired,
  );

  const isAuthenticated = status === "authenticated";

  return (
    <PlatformShell
      user={isAuthenticated ? user : null}
      sessionSecondsRemaining={isAuthenticated ? secondsRemaining : null}
      onSignOut={
        isAuthenticated
          ? () => {
              signOutPlatform();
              router.replace("/platform/login");
            }
          : undefined
      }
    >
      {children}
    </PlatformShell>
  );
}
