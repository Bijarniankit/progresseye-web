"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";

export function ActiveSessionGateCard({
  email,
  onSignOut,
}: {
  email: string;
  onSignOut: () => Promise<void>;
}) {
  const t = useTranslations("auth.shared");
  const [signingOut, setSigningOut] = React.useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
      <h1 className="font-display text-2xl font-bold text-[var(--color-text)]">
        {t("signOutFirstTitle")}
      </h1>
      <p className="mt-2 text-sm text-[var(--color-text-muted)]">
        {t("signOutFirstBody", { email })}
      </p>
      <div className="mt-6 flex flex-col gap-3">
        <Button type="button" onClick={() => void handleSignOut()} disabled={signingOut}>
          {signingOut ? "..." : t("signOutFirstButton")}
        </Button>
        <Link
          href="/login"
          className="text-center text-sm text-[var(--color-brand)] hover:underline"
        >
          {t("backToLogin")}
        </Link>
      </div>
    </div>
  );
}

export function ExpiredLinkCard({
  actionHref,
  actionLabel,
  badge,
}: {
  actionHref: string;
  actionLabel: string;
  badge: string;
}) {
  const t = useTranslations("auth.shared");

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
      <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
        {badge}
      </div>
      <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
        {t("linkExpiredTitle")}
      </h1>
      <p className="mt-2 text-sm text-[var(--color-text-muted)]">{t("linkExpiredBody")}</p>
      <div className="mt-6 flex flex-col gap-3">
        <Link
          href={actionHref}
          className="inline-flex h-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] px-4 text-sm font-medium text-[var(--color-brand-foreground)] hover:opacity-90"
        >
          {actionLabel}
        </Link>
        <Link
          href="/login"
          className="text-center text-sm text-[var(--color-text-muted)] hover:underline"
        >
          {t("backToLogin")}
        </Link>
      </div>
    </div>
  );
}
