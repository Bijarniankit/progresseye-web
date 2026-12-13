"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ActiveSessionGateCard, ExpiredLinkCard } from "@/components/auth/auth-guards";
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import { authControllerResetPassword } from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import { useAuth } from "@/lib/auth/auth-context";
import { useFragmentToken } from "@/lib/auth/fragment-token";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";

export function ResetPasswordForm() {
  const t = useTranslations("auth.resetPassword");
  const tShared = useTranslations("auth.shared");
  const { status, user, logout } = useAuth();

  const [token, setToken, ready] = useFragmentToken();
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [succeeded, setSucceeded] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();

  const newPasswordRef = React.useRef<HTMLInputElement>(null);
  const confirmPasswordRef = React.useRef<HTMLInputElement>(null);
  const submitInFlightRef = React.useRef(false);

  if (!ready) {
    return null;
  }

  if (status === "authenticated" && user) {
    return <ActiveSessionGateCard email={user.email} onSignOut={logout} />;
  }

  if (succeeded) {
    return (
      <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
        <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
          {t("badge")}
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
          {t("successTitle")}
        </h1>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">{t("successBody")}</p>
        <div className="mt-6">
          <Link
            href="/login"
            className="inline-flex h-10 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] px-4 text-sm font-medium text-[var(--color-brand-foreground)] hover:opacity-90"
          >
            {tShared("backToLogin")}
          </Link>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <ExpiredLinkCard
        badge={t("badge")}
        actionHref="/forgot-password"
        actionLabel={t("requestNewLink")}
      />
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitInFlightRef.current) return;
    setFormError(null);

    const errors: { newPassword?: string; confirmPassword?: string } = {};
    if (!newPassword) {
      errors.newPassword = tShared("passwordRequired");
    } else if (newPassword.length < 12) {
      errors.newPassword = tShared("passwordMinLength");
    }

    if (!confirmPassword) {
      errors.confirmPassword = tShared("confirmPasswordRequired");
    } else if (newPassword && confirmPassword !== newPassword) {
      errors.confirmPassword = tShared("confirmPasswordMismatch");
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.newPassword) {
        newPasswordRef.current?.focus();
      } else if (errors.confirmPassword) {
        confirmPasswordRef.current?.focus();
      }
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    clearCountdown();
    try {
      await authControllerResetPassword({ token, newPassword });
      setToken(null);
      setNewPassword("");
      setConfirmPassword("");
      setSucceeded(true);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        const action = resolveErrorAction(err.status, err.problem.code);
        if (action.action === "SHOW_RATE_LIMIT" || err.status === 429) {
          startCountdown(err.retryAfter ?? 60);
        } else if (err.status === 400 || err.status === 401 || err.status === 404) {
          setFormError(t("errorInvalidToken"));
        } else {
          setFormError(tShared("errorGeneric"));
        }
      } else {
        setFormError(tShared("errorGeneric"));
      }
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
      <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
        {t("badge")}
      </div>
      <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-[var(--color-text)]">
        {t("title")}
      </h1>
      <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>

      {(formError || retryAfterSeconds > 0) && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 rounded-[var(--radius-md)] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {retryAfterSeconds > 0
            ? tShared("errorRateLimited", { seconds: retryAfterSeconds })
            : formError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="reset-password">{tShared("passwordLabel")}</Label>
          <Input
            ref={newPasswordRef}
            id="reset-password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            aria-invalid={Boolean(fieldErrors.newPassword)}
            aria-describedby={
              fieldErrors.newPassword ? "reset-password-error" : "reset-password-hint"
            }
          />
          <p id="reset-password-hint" className="text-xs text-[var(--color-text-muted)]">
            {tShared("passwordHint")}
          </p>
          <PasswordStrengthMeter password={newPassword} />
          {fieldErrors.newPassword && (
            <p id="reset-password-error" className="text-xs font-medium text-destructive">
              {fieldErrors.newPassword}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reset-confirm-password">{tShared("confirmPasswordLabel")}</Label>
          <Input
            ref={confirmPasswordRef}
            id="reset-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
            aria-describedby={
              fieldErrors.confirmPassword ? "reset-confirm-password-error" : undefined
            }
          />
          {fieldErrors.confirmPassword && (
            <p id="reset-confirm-password-error" className="text-xs font-medium text-destructive">
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={submitting || retryAfterSeconds > 0}>
          {submitting ? t("submitting") : t("submit")}
        </Button>
      </form>

      <div className="mt-6 border-t border-[var(--color-border)] pt-4 text-center text-xs">
        <Link href="/forgot-password" className="text-[var(--color-brand)] hover:underline">
          {t("requestNewLink")}
        </Link>
      </div>
    </div>
  );
}
