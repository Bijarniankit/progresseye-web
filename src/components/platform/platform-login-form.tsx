"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { platformAuthControllerLogin } from "@/lib/api/generated/endpoints/platform-auth/platform-auth";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";
import { usePlatformAuth } from "@/lib/platform/platform-auth-context";
import { mapPlatformApiError } from "@/lib/platform/platform-error-helpers";

export interface PlatformLoginFormProps {
  previewNotice?: string | null;
  previewError?: string | null;
  previewRateLimitSeconds?: number;
  disableNavigation?: boolean;
}

export function PlatformLoginForm({
  previewNotice,
  previewError,
  previewRateLimitSeconds,
  disableNavigation = false,
}: PlatformLoginFormProps = {}) {
  const t = useTranslations("app.platform.login");
  const router = useRouter();
  const { authNotice, setAuthNotice, applyPlatformLoginResponse } = usePlatformAuth();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(previewError ?? null);
  const [fieldErrors, setFieldErrors] = React.useState<{ email?: string; password?: string }>({});
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();

  const emailRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (previewRateLimitSeconds && previewRateLimitSeconds > 0) {
      startCountdown(previewRateLimitSeconds);
    }
  }, [previewRateLimitSeconds, startCountdown]);

  const effectiveNotice = previewNotice !== undefined ? previewNotice : authNotice;
  const activeError = formError;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (disableNavigation) return;

    setFormError(null);
    setAuthNotice(null);

    const trimmedEmail = email.trim();
    const nextErrors: { email?: string; password?: string } = {};
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      nextErrors.email = t("emailRequired");
    }
    if (!password) {
      nextErrors.password = t("passwordRequired");
    }
    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.email) {
        emailRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }
      return;
    }

    setSubmitting(true);
    clearCountdown();
    try {
      const dto = await platformAuthControllerLogin({
        email: trimmedEmail,
        password,
      });
      setPassword("");
      const pending = applyPlatformLoginResponse(dto);
      if (pending.kind === "platform_pwd_change_pending") {
        router.push("/platform/first-login");
      } else {
        router.push("/platform/2fa");
      }
    } catch (err) {
      if (err instanceof ApiProblemError) {
        const mapped = mapPlatformApiError(err, { isPlatformConsole: false });
        if (mapped.kind === "rate_limit") {
          startCountdown(mapped.retryAfter ?? 60);
        } else if (mapped.kind === "unavailable") {
          setFormError(t("errorServiceUnavailable"));
        } else if (mapped.kind === "validation") {
          setFieldErrors({
            email: mapped.fieldErrors.email,
            password: mapped.fieldErrors.password,
          });
          setFormError(t("errorInvalidCredentials"));
        } else {
          setFormError(t("errorInvalidCredentials"));
        }
      } else {
        setFormError(t("errorServiceUnavailable"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-sm sm:p-8">
      <div className="inline-flex items-center rounded-full border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] px-3 py-1 text-xs font-medium text-[var(--color-badge-info-text)]">
        {t("badge")}
      </div>
      <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-[var(--color-text)]">
        {t("title")}
      </h1>
      <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>

      {effectiveNotice && (
        <div
          role="status"
          className="mt-4 rounded-[var(--radius-md)] border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-4 py-3 text-sm text-[var(--color-badge-warning-text)]"
        >
          {effectiveNotice}
        </div>
      )}

      {(activeError || retryAfterSeconds > 0) && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 rounded-[var(--radius-md)] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-[var(--color-danger-text)]"
        >
          {retryAfterSeconds > 0
            ? t("errorRateLimited", { seconds: retryAfterSeconds })
            : activeError}
        </div>
      )}

      <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
        <div className="space-y-2">
          <Label htmlFor="platform-login-email">{t("emailLabel")}</Label>
          <Input
            ref={emailRef}
            id="platform-login-email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder={t("emailPlaceholder")}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "platform-login-email-error" : undefined}
          />
          {fieldErrors.email && (
            <p
              id="platform-login-email-error"
              className="text-xs font-medium text-[var(--color-danger-text)]"
            >
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="platform-login-password">{t("passwordLabel")}</Label>
          <Input
            ref={passwordRef}
            id="platform-login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "platform-login-password-error" : undefined}
          />
          {fieldErrors.password && (
            <p
              id="platform-login-password-error"
              className="text-xs font-medium text-[var(--color-danger-text)]"
            >
              {fieldErrors.password}
            </p>
          )}
        </div>

        <Button
          type="submit"
          className="h-11 w-full"
          disabled={submitting || retryAfterSeconds > 0}
        >
          {submitting ? t("submittingButton") : t("submitButton")}
        </Button>
      </form>
    </div>
  );
}
