"use client";

import { ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/auth-context";
import { filterDashboardCapabilities } from "@/lib/navigation/nav-registry";

export function DashboardOverview() {
  const t = useTranslations("app.dashboard");
  const tShell = useTranslations("app.shell");
  const { user } = useAuth();
  const { effectivePermissions, enabledFeatures } = useAppWorkspace();

  const capabilities = filterDashboardCapabilities(effectivePermissions, enabledFeatures);
  const firstName = user?.firstName?.trim();
  const isTwoFactorEnabled = user?.isTwoFactorEnabled === true;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
          <span>{t("badge")}</span>
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--color-text)]">
          {firstName ? t("welcome", { name: firstName }) : t("welcomeFallback")}
        </h2>
        <p className="text-sm text-[var(--color-text-muted)] max-w-2xl">{t("subtitle")}</p>
      </div>

      {/* Factual Account & Security Empty-State Card */}
      <section
        aria-label={t("emptyTitle")}
        className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-[var(--shadow-e1)]"
      >
        <div className="max-w-2xl space-y-3">
          {isTwoFactorEnabled ? (
            <div className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)]">
              <ShieldCheck className="h-4 w-4 text-[var(--color-brand)] shrink-0" />
              <span>{tShell("twoFactorEnabledChip")}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)]">
              <ShieldAlert className="h-4 w-4 text-[var(--color-status-warning)] shrink-0" />
              <span>{t("completeTwoFactor")}</span>
            </div>
          )}

          <h3 className="font-display text-xl font-semibold text-[var(--color-text)]">
            {t("emptyTitle")}
          </h3>
          <p className="text-sm leading-relaxed text-[var(--color-text-muted)]">{t("emptyBody")}</p>

          <div className="pt-2">
            <Button asChild size="sm">
              <Link href="/settings/security">{t("reviewSecurity")}</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Permission-Driven Capability Summary */}
      <section aria-label={t("capabilitiesHeading")} className="space-y-3">
        <h3 className="text-sm font-semibold text-[var(--color-text)]">
          {t("capabilitiesHeading")}
        </h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
              {t("cap.securityEyebrow")}
            </p>
            <p className="mt-2 font-display text-base font-semibold text-[var(--color-text)]">
              {t("cap.securityTitle")}
            </p>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t("cap.securityBody")}</p>
          </div>

          {capabilities.map((cap) => (
            <div
              key={cap.id}
              data-capability={cap.id}
              className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                {t(cap.eyebrowKey)}
              </p>
              <p className="mt-2 font-display text-base font-semibold text-[var(--color-text)]">
                {t(cap.titleKey)}
              </p>
              <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t(cap.bodyKey)}</p>
            </div>
          ))}
        </div>

        {capabilities.length === 0 && (
          <p className="text-xs text-[var(--color-text-muted)]">{t("noExtraPermissions")}</p>
        )}
      </section>
    </div>
  );
}
