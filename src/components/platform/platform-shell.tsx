"use client";

import { LogOut, Moon, ShieldAlert, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { Platform2FaVerifyResponseDtoUser } from "@/lib/api/generated/model";
import { formatRemainingCountdown } from "@/lib/platform/platform-auth-context";

export interface PlatformShellProps {
  children: React.ReactNode;
  user?: Platform2FaVerifyResponseDtoUser | null;
  sessionSecondsRemaining?: number | null;
  onSignOut?: () => void;
}

export function PlatformShell({
  children,
  user,
  sessionSecondsRemaining,
  onSignOut,
}: PlatformShellProps) {
  const t = useTranslations("app.platform.shell");
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email
    : null;

  return (
    <div className="min-h-screen bg-[var(--color-surface)] text-[var(--color-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-surface-card)]">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] text-[var(--color-brand)]">
              <ShieldAlert className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--color-text)]">
                {t("consoleTitle")}
              </p>
              <span className="hidden rounded-full border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-badge-info-text)] sm:inline-flex">
                {t("consoleBadge")}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {typeof sessionSecondsRemaining === "number" && sessionSecondsRemaining > 0 && (
              <span
                className="hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-2.5 py-1 text-xs font-mono text-[var(--color-text-muted)] md:inline-flex"
                aria-live="off"
              >
                {t("sessionCountdown", {
                  time: formatRemainingCountdown(sessionSecondsRemaining),
                })}
              </span>
            )}

            {displayName && (
              <span className="hidden max-w-48 truncate text-xs font-medium text-[var(--color-text-muted)] sm:inline">
                {displayName}
              </span>
            )}

            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11"
              aria-label={t("themeToggle")}
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              {mounted && resolvedTheme === "dark" ? (
                <Sun className="size-4" aria-hidden="true" />
              ) : (
                <Moon className="size-4" aria-hidden="true" />
              )}
            </Button>

            {onSignOut && (
              <Button
                type="button"
                variant="outline"
                className="h-11 gap-2 px-3"
                onClick={onSignOut}
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span>{t("signOut")}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
