"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ActiveSessionGateCard } from "@/components/auth/auth-guards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import {
  authControllerResendVerification,
  authControllerVerifyEmail,
} from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import { useAuth } from "@/lib/auth/auth-context";
import { useFragmentToken } from "@/lib/auth/fragment-token";
import { normalizeAndValidateSlug, TENANT_SLUG_COOKIE } from "@/lib/auth/tenant-slug";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";

function readTenantSlugCookie(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${TENANT_SLUG_COOKIE}=`));
  if (!match) return "";
  try {
    return decodeURIComponent(match.slice(TENANT_SLUG_COOKIE.length + 1));
  } catch {
    return "";
  }
}

export function VerifyEmailForm() {
  const t = useTranslations("auth.verifyEmail");
  const tLogin = useTranslations("auth.login");
  const tShared = useTranslations("auth.shared");
  const { status, user, logout } = useAuth();

  const [token, setToken, ready] = useFragmentToken();
  const [verifyState, setVerifyState] = React.useState<
    "ready_to_confirm" | "verifying" | "verified" | "expired"
  >(() => (token ? "ready_to_confirm" : "expired"));
  const verifyStartedRef = React.useRef(false);

  const [schoolSlug, setSchoolSlug] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [resending, setResending] = React.useState(false);
  const [resendSuccess, setResendSuccess] = React.useState(false);
  const [resendError, setResendError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{
    schoolSlug?: string;
    email?: string;
  }>({});
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();

  const schoolSlugRef = React.useRef<HTMLInputElement>(null);
  const emailRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const cookieSlug = readTenantSlugCookie();
    if (cookieSlug) {
      setSchoolSlug(cookieSlug);
    }
  }, []);

  React.useEffect(() => {
    if (token && !verifyStartedRef.current) {
      setVerifyState((prev) => (prev === "expired" ? "ready_to_confirm" : prev));
    }
  }, [token]);

  const handleConfirmEmail = async () => {
    if (!token || status === "authenticated" || status === "loading") {
      return;
    }
    if (verifyStartedRef.current) {
      return;
    }
    verifyStartedRef.current = true;
    setVerifyState("verifying");

    try {
      await authControllerVerifyEmail({ token });
      setToken(null);
      setVerifyState("verified");
    } catch {
      setToken(null);
      setVerifyState("expired");
    }
  };

  if (!ready) {
    return null;
  }

  if (status === "authenticated" && user) {
    return <ActiveSessionGateCard email={user.email} onSignOut={logout} />;
  }

  if (verifyState === "ready_to_confirm" && token) {
    return (
      <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
        <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
          {t("badge")}
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
          {t("confirmTitle")}
        </h1>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">{t("confirmBody")}</p>
        <Button type="button" className="mt-6 w-full" onClick={() => void handleConfirmEmail()}>
          {t("confirmButton")}
        </Button>
      </div>
    );
  }

  if (verifyState === "verifying") {
    return (
      <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
        <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
          {t("badge")}
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
          {t("title")}
        </h1>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]" role="status">
          {t("verifying")}
        </p>
      </div>
    );
  }

  if (verifyState === "verified") {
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

  const handleResend = async (event: React.FormEvent) => {
    event.preventDefault();
    setResendError(null);

    const normalizedSlug = normalizeAndValidateSlug(schoolSlug);
    const trimmedEmail = email.trim();
    const errors: { schoolSlug?: string; email?: string } = {};

    if (!normalizedSlug) {
      errors.schoolSlug = schoolSlug.trim()
        ? tLogin("schoolSlugInvalid")
        : tLogin("schoolSlugRequired");
    }
    if (!trimmedEmail) {
      errors.email = tLogin("emailRequired");
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = tLogin("emailInvalid");
    }

    setFieldErrors(errors);
    if (!normalizedSlug || Object.keys(errors).length > 0) {
      if (errors.schoolSlug) {
        schoolSlugRef.current?.focus();
      } else if (errors.email) {
        emailRef.current?.focus();
      }
      return;
    }

    setResending(true);
    clearCountdown();
    try {
      await authControllerResendVerification({
        schoolSlug: normalizedSlug,
        email: trimmedEmail,
      });
      setResendSuccess(true);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        const action = resolveErrorAction(err.status, err.problem.code);
        if (action.action === "SHOW_RATE_LIMIT" || err.status === 429) {
          startCountdown(err.retryAfter ?? 60);
        } else {
          setResendError(tShared("errorGeneric"));
        }
      } else {
        setResendError(tShared("errorGeneric"));
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
      <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
        {t("badge")}
      </div>
      <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
        {resendSuccess ? t("resendSuccessTitle") : tShared("linkExpiredTitle")}
      </h1>
      <p className="mt-2 text-sm text-[var(--color-text-muted)]">
        {resendSuccess ? t("resendSuccessBody") : tShared("linkExpiredBody")}
      </p>

      {resendSuccess ? (
        <div className="mt-6">
          <Link
            href="/login"
            className="text-sm font-medium text-[var(--color-brand)] hover:underline"
          >
            {tShared("backToLogin")}
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-6 border-t border-[var(--color-border)] pt-5">
            <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
              {t("resendTitle")}
            </h2>
            <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t("resendSubtitle")}</p>
          </div>

          {(resendError || retryAfterSeconds > 0) && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 rounded-[var(--radius-md)] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {retryAfterSeconds > 0
                ? tShared("errorRateLimited", { seconds: retryAfterSeconds })
                : resendError}
            </div>
          )}

          <form onSubmit={handleResend} noValidate className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="verify-school-slug">{tLogin("schoolSlugLabel")}</Label>
              <Input
                ref={schoolSlugRef}
                id="verify-school-slug"
                name="schoolSlug"
                type="text"
                autoComplete="organization"
                value={schoolSlug}
                onChange={(e) => setSchoolSlug(e.target.value)}
                placeholder={tLogin("schoolSlugPlaceholder")}
                aria-invalid={Boolean(fieldErrors.schoolSlug)}
                aria-describedby={
                  fieldErrors.schoolSlug ? "verify-school-slug-error" : "verify-school-slug-hint"
                }
              />
              <p id="verify-school-slug-hint" className="text-xs text-[var(--color-text-muted)]">
                {tLogin("schoolSlugHint")}
              </p>
              {fieldErrors.schoolSlug && (
                <p id="verify-school-slug-error" className="text-xs font-medium text-destructive">
                  {fieldErrors.schoolSlug}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="verify-email">{tLogin("emailLabel")}</Label>
              <Input
                ref={emailRef}
                id="verify-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={tLogin("emailPlaceholder")}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "verify-email-error" : undefined}
              />
              {fieldErrors.email && (
                <p id="verify-email-error" className="text-xs font-medium text-destructive">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={resending || retryAfterSeconds > 0}>
              {resending ? t("resendSubmitting") : t("resendSubmit")}
            </Button>
          </form>

          <div className="mt-6 border-t border-[var(--color-border)] pt-4 text-center text-xs">
            <Link href="/login" className="text-[var(--color-brand)] hover:underline">
              {tShared("backToLogin")}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
