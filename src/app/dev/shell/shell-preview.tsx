"use client";

import { AlertCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { AppShellSkeleton } from "@/components/app/app-session-gate";
import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { APP_NAV_ITEMS } from "@/lib/navigation/nav-registry";

type PreviewState = "default" | "loading" | "refresh_error" | "two_factor_gate" | "link_expired";

export function ShellPreview() {
  const tShell = useTranslations("app.shell");
  const tDash = useTranslations("app.dashboard");
  const tShared = useTranslations("auth.shared");
  const [previewState, setPreviewState] = React.useState<PreviewState>(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("state");
      if (
        param === "loading" ||
        param === "refresh_error" ||
        param === "two_factor_gate" ||
        param === "link_expired"
      ) {
        return param;
      }
    }
    return "default";
  });

  if (previewState === "loading") {
    return <AppShellSkeleton label={tShell("loadingWorkspace")} />;
  }

  if (previewState === "refresh_error") {
    return (
      <div className="min-h-dvh bg-[var(--color-surface)] flex items-center justify-center p-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e2)] space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-status-danger)]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {tShell("sessionRefreshError")}
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <Button type="button" onClick={() => setPreviewState("default")}>
              {tShell("retrySession")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setPreviewState("default")}>
              {tShell("signOut")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (previewState === "link_expired") {
    return (
      <div className="min-h-dvh bg-[var(--color-surface)] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-[var(--shadow-e1)]">
          <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
            {tDash("badge")}
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
            {tShared("expiredTitle")}
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">{tShared("expiredBody")}</p>
          <div className="mt-6">
            <Button type="button" onClick={() => setPreviewState("default")}>
              {tShared("backToLogin")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AppShell
      navItems={APP_NAV_ITEMS}
      pageTitle={tShell("navDashboard")}
      schoolSlug="heritage-academy"
      user={{
        email: "principal@heritage.edu",
        firstName: "Pat",
        lastName: "Principal",
        roles: ["principal"],
      }}
      onLogout={() => setPreviewState("default")}
      onLogoutAll={() => setPreviewState("default")}
      disableNavigation
    >
      {previewState === "two_factor_gate" ? (
        <div className="mx-auto max-w-md space-y-4">
          <div
            role="status"
            className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex items-start gap-3"
          >
            <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-status-warning)]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {tShell("twoFactorGateTitle")}
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">
                {tShell("twoFactorGateBody")}
              </p>
            </div>
          </div>
          <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 space-y-3">
            <p className="text-sm font-semibold text-[var(--color-text)]">
              {tDash("completeTwoFactor")}
            </p>
            <Button type="button" size="sm" onClick={() => setPreviewState("default")}>
              {tDash("reviewSecurity")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
              <span>{tDash("badge")}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--color-text)]">
              {tDash("welcome", { name: "Pat" })}
            </h2>
            <p className="text-sm text-[var(--color-text-muted)] max-w-2xl">{tDash("subtitle")}</p>
          </div>

          <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-[var(--shadow-e1)]">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)]">
                <ShieldCheck className="h-4 w-4 text-[var(--color-brand)] shrink-0" />
                <span>{tShell("twoFactorEnabledChip")}</span>
              </div>
              <h3 className="font-display text-xl font-semibold text-[var(--color-text)]">
                {tDash("emptyTitle")}
              </h3>
              <p className="text-sm leading-relaxed text-[var(--color-text-muted)]">
                {tDash("emptyBody")}
              </p>
              <div className="pt-2">
                <Button type="button" size="sm">
                  {tDash("reviewSecurity")}
                </Button>
              </div>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
