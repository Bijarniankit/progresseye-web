"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { platformAuthControllerFirstLoginPassword } from "@/lib/api/generated/endpoints/platform-auth/platform-auth";
import { ErrorCode } from "@/lib/api/generated/model";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";
import {
  formatRemainingCountdown,
  useExpiryCountdown,
  usePlatformAuth,
} from "@/lib/platform/platform-auth-context";
import { mapPlatformApiError } from "@/lib/platform/platform-error-helpers";

export interface PlatformFirstLoginFormProps {
  disableAutoRedirect?: boolean;
}

/**
 * Forced first-login password change for bootstrapped/reset platform administrators.
 * Deliberately avoids hard-coding password length rules: relies on the shared
 * PasswordStrengthMeter and surfaces API VALIDATION_ERROR / invalidParams by code.
 */
export function PlatformFirstLoginForm({
  disableAutoRedirect = false,
}: PlatformFirstLoginFormProps = {}) {
  const effectiveDisableRedirect = process.env.NODE_ENV !== "production" && disableAutoRedirect;
  const t = useTranslations("app.platform.firstLogin");
  const router = useRouter();
  const { status, pendingState, applyPlatformLoginResponse, expirePlatformSession } =
    usePlatformAuth();

  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();

  const newPasswordRef = React.useRef<HTMLInputElement>(null);
  const confirmPasswordRef = React.useRef<HTMLInputElement>(null);

  const isPendingMatch = pendingState?.kind === "platform_pwd_change_pending";

  const handleWindowExpired = React.useCallback(() => {
    expirePlatformSession(t("errorExpired"));
    if (!effectiveDisableRedirect) {
      router.replace("/platform/login");
    }
  }, [effectiveDisableRedirect, expirePlatformSession, t, router]);

  const { secondsRemaining } = useExpiryCountdown(
    isPendingMatch ? pendingState.expiresAtMs : null,
    handleWindowExpired,
  );

  React.useEffect(() => {
    if (!effectiveDisableRedirect && !isPendingMatch && status === "unauthenticated") {
      router.replace("/platform/login");
    }
  }, [effectiveDisableRedirect, isPendingMatch, status, router]);

  if (!isPendingMatch) {
    return null;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    setFormError(null);
    const nextErrors: { newPassword?: string; confirmPassword?: string } = {};
    if (!newPassword) {
      nextErrors.newPassword = t("passwordRequired");
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = t("confirmRequired");
    } else if (newPassword && confirmPassword !== newPassword) {
      nextErrors.confirmPassword = t("confirmMismatch");
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.newPassword) {
        newPasswordRef.current?.focus();
      } else {
        confirmPasswordRef.current?.focus();
      }
      return;
    }

    if (!pendingState || pendingState.kind !== "platform_pwd_change_pending") {
      handleWindowExpired();
      return;
    }

    setSubmitting(true);
    clearCountdown();
    try {
      const dto = await platformAuthControllerFirstLoginPassword(
        { newPassword },
        {
          headers: {
            Authorization: `Bearer ${pendingState.temporaryToken}`,
          },
        },
      );
      setNewPassword("");
      setConfirmPassword("");
      applyPlatformLoginResponse(dto);
      router.push("/platform/2fa");
    } catch (err) {
      if (err instanceof ApiProblemError) {
        if (err.status === 401 || err.problem.code === ErrorCode.PASSWORD_CHANGE_REQUIRED) {
          handleWindowExpired();
          return;
        }
        const mapped = mapPlatformApiError(err, { isPlatformConsole: false });
        if (mapped.kind === "rate_limit") {
          startCountdown(mapped.retryAfter ?? 60);
        } else if (mapped.kind === "validation") {
          if (mapped.fieldErrors.newPassword) {
            setFieldErrors({ newPassword: mapped.fieldErrors.newPassword });
            newPasswordRef.current?.focus();
          } else {
            setFormError(t("errorValidation"));
          }
        } else {
          setFormError(t("errorValidation"));
        }
      } else {
        setFormError(t("errorValidation"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center rounded-full border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-3 py-1 text-xs font-medium text-[var(--color-badge-warning-text)]">
          {t("badge")}
        </div>
        {secondsRemaining > 0 && (
          <span className="font-mono text-xs text-[var(--color-text-muted)]">
            {t("windowRemaining", { time: formatRemainingCountdown(secondsRemaining) })}
          </span>
        )}
      </div>

      <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-[var(--color-text)]">
        {t("title")}
      </h1>
      <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>

      {(formError || retryAfterSeconds > 0) && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 rounded-[var(--radius-md)] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-[var(--color-danger-text)]"
        >
          {retryAfterSeconds > 0 ? t("errorValidation") : formError}
        </div>
      )}

      <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
        <div className="space-y-2">
          <Label htmlFor="platform-new-password">{t("newPasswordLabel")}</Label>
          <Input
            ref={newPasswordRef}
            id="platform-new-password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
              if (fieldErrors.newPassword) {
                setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.newPassword)}
            aria-describedby={fieldErrors.newPassword ? "platform-new-password-error" : undefined}
          />
          {fieldErrors.newPassword && (
            <p
              id="platform-new-password-error"
              className="text-xs font-medium text-[var(--color-danger-text)]"
            >
              {fieldErrors.newPassword}
            </p>
          )}
          <PasswordStrengthMeter password={newPassword} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="platform-confirm-password">{t("confirmPasswordLabel")}</Label>
          <Input
            ref={confirmPasswordRef}
            id="platform-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (fieldErrors.confirmPassword) {
                setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
            aria-describedby={
              fieldErrors.confirmPassword ? "platform-confirm-password-error" : undefined
            }
          />
          {fieldErrors.confirmPassword && (
            <p
              id="platform-confirm-password-error"
              className="text-xs font-medium text-[var(--color-danger-text)]"
            >
              {fieldErrors.confirmPassword}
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

        <Button
          type="button"
          variant="ghost"
          className="h-11 w-full"
          onClick={() => {
            expirePlatformSession(t("errorExpired"));
            if (!disableAutoRedirect) {
              router.replace("/platform/login");
            }
          }}
        >
          {t("backToLogin")}
        </Button>
      </form>
    </div>
  );
}
