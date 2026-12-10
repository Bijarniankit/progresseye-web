"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import { authControllerVerifyRecoveryCode } from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import { useAuth } from "@/lib/auth/auth-context";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";

export function TwoFactorRecoveryForm() {
  const t = useTranslations("auth.twoFactorRecovery");
  const tShared = useTranslations("auth.shared");
  const router = useRouter();
  const { pendingState, applyLoginResponse } = useAuth();

  const [recoveryCode, setRecoveryCode] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [codeError, setCodeError] = React.useState<string | undefined>(undefined);
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();
  const codeRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!pendingState || pendingState.kind !== "2fa_pending") {
      router.replace("/login");
    }
  }, [pendingState, router]);

  if (!pendingState || pendingState.kind !== "2fa_pending") {
    return null;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const trimmedCode = recoveryCode.trim();
    if (trimmedCode.length < 8) {
      setCodeError(t("codeInvalid"));
      codeRef.current?.focus();
      return;
    }
    setCodeError(undefined);

    setSubmitting(true);
    clearCountdown();
    try {
      const dto = await authControllerVerifyRecoveryCode({
        temporaryToken: pendingState.temporaryToken,
        recoveryCode: trimmedCode,
      });
      setRecoveryCode("");
      applyLoginResponse(dto);
      router.push("/login");
    } catch (err) {
      if (err instanceof ApiProblemError) {
        const action = resolveErrorAction(err.status, err.problem.code);
        if (action.action === "SHOW_RATE_LIMIT" || err.status === 429) {
          startCountdown(err.retryAfter ?? 60);
        } else if (err.status === 400 || err.status === 401) {
          setFormError(t("errorInvalidCode"));
        } else {
          setFormError(tShared("errorGeneric"));
        }
      } else {
        setFormError(tShared("errorGeneric"));
      }
    } finally {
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
          <Label htmlFor="twofa-recovery-code">{t("codeLabel")}</Label>
          <Input
            ref={codeRef}
            id="twofa-recovery-code"
            name="recoveryCode"
            type="text"
            autoComplete="off"
            value={recoveryCode}
            onChange={(e) => setRecoveryCode(e.target.value)}
            placeholder={t("codePlaceholder")}
            aria-invalid={Boolean(codeError)}
            aria-describedby={codeError ? "twofa-recovery-code-error" : undefined}
          />
          {codeError && (
            <p id="twofa-recovery-code-error" className="text-xs font-medium text-destructive">
              {codeError}
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={submitting || retryAfterSeconds > 0}>
          {submitting ? t("submitting") : t("submit")}
        </Button>
      </form>

      <div className="mt-6 flex flex-col gap-2 border-t border-[var(--color-border)] pt-4 text-center text-xs">
        <Link href="/2fa/verify" className="text-[var(--color-brand)] hover:underline">
          {t("useTotpLink")}
        </Link>
        <Link href="/login" className="text-[var(--color-text-muted)] hover:underline">
          {tShared("backToLogin")}
        </Link>
      </div>
    </div>
  );
}
