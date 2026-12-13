"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ActiveSessionGateCard, ExpiredLinkCard } from "@/components/auth/auth-guards";
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import { authControllerJoinInvite } from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import type { LoginResponseDto } from "@/lib/api/generated/model";
import { useAuth } from "@/lib/auth/auth-context";
import { useFragmentToken } from "@/lib/auth/fragment-token";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";

export function JoinSchoolForm() {
  const t = useTranslations("auth.joinSchool");
  const tShared = useTranslations("auth.shared");
  const router = useRouter();
  const { status, user, logout, applyLoginResponse } = useAuth();

  const [token, setToken, ready] = useFragmentToken();
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [succeeded, setSucceeded] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();

  const passwordRef = React.useRef<HTMLInputElement>(null);
  const confirmPasswordRef = React.useRef<HTMLInputElement>(null);
  const submitInFlightRef = React.useRef(false);

  if (!ready) {
    return null;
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

  if (status === "authenticated" && user) {
    return <ActiveSessionGateCard email={user.email} onSignOut={logout} />;
  }

  if (!token) {
    return (
      <ExpiredLinkCard badge={t("badge")} actionHref="/login" actionLabel={t("requestNewLink")} />
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitInFlightRef.current) return;
    setFormError(null);

    const errors: { password?: string; confirmPassword?: string } = {};
    if (!password) {
      errors.password = tShared("passwordRequired");
    } else if (password.length < 12) {
      errors.password = tShared("passwordMinLength");
    }

    if (!confirmPassword) {
      errors.confirmPassword = tShared("confirmPasswordRequired");
    } else if (password && confirmPassword !== password) {
      errors.confirmPassword = tShared("confirmPasswordMismatch");
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.password) {
        passwordRef.current?.focus();
      } else if (errors.confirmPassword) {
        confirmPasswordRef.current?.focus();
      }
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    clearCountdown();
    try {
      const res = (await authControllerJoinInvite({
        token,
        password,
      })) as unknown as Partial<LoginResponseDto> | undefined;
      setToken(null);
      setPassword("");
      setConfirmPassword("");

      if (res && (res.accessToken || res.temporaryToken) && res.user) {
        const outcome = applyLoginResponse(res as LoginResponseDto);
        if (outcome.kind === "2fa_setup_pending") {
          router.push("/2fa/setup");
          return;
        }
        if (outcome.kind === "2fa_pending") {
          router.push("/2fa/verify");
          return;
        }
      }
      setSucceeded(true);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        const action = resolveErrorAction(err.status, err.problem.code);
        if (action.action === "SHOW_RATE_LIMIT" || err.status === 429) {
          startCountdown(err.retryAfter ?? 60);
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
          <Label htmlFor="join-password">{tShared("passwordLabel")}</Label>
          <Input
            ref={passwordRef}
            id="join-password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "join-password-error" : "join-password-hint"}
          />
          <p id="join-password-hint" className="text-xs text-[var(--color-text-muted)]">
            {tShared("passwordHint")}
          </p>
          <PasswordStrengthMeter password={password} />
          {fieldErrors.password && (
            <p id="join-password-error" className="text-xs font-medium text-destructive">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="join-confirm-password">{tShared("confirmPasswordLabel")}</Label>
          <Input
            ref={confirmPasswordRef}
            id="join-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
            aria-describedby={fieldErrors.confirmPassword ? "join-confirm-error" : undefined}
          />
          {fieldErrors.confirmPassword && (
            <p id="join-confirm-error" className="text-xs font-medium text-destructive">
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={submitting || retryAfterSeconds > 0}>
          {submitting ? t("submitting") : t("submit")}
        </Button>
      </form>

      <div className="mt-6 border-t border-[var(--color-border)] pt-4 text-center text-xs">
        <Link href="/login" className="text-[var(--color-brand)] hover:underline">
          {tShared("backToLogin")}
        </Link>
      </div>
    </div>
  );
}
