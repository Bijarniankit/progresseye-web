"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import {
  authControllerEnable2Fa,
  authControllerSetup2Fa,
} from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import type { LoginResponseDto } from "@/lib/api/generated/model";
import { useAuth } from "@/lib/auth/auth-context";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";

const DynamicTotpQrCode = dynamic(() => import("@/components/auth/totp-qr-code"), {
  ssr: false,
});

export interface TwoFactorSetupFormProps {
  mode?: "pending" | "authenticated";
  onAuthenticatedComplete?: () => void;
}

export function TwoFactorSetupForm({
  mode = "pending",
  onAuthenticatedComplete,
}: TwoFactorSetupFormProps = {}) {
  const isAuthenticatedMode = mode === "authenticated";
  const t = useTranslations("auth.twoFactorSetup");
  const tShared = useTranslations("auth.shared");
  const tShell = useTranslations("app.shell");
  const router = useRouter();
  const { pendingState, applyLoginResponse, clearPendingState, setAuthNotice } = useAuth();

  const [setupData, setSetupData] = React.useState<{ secret: string; uri: string } | null>(null);
  const [loadingSetup, setLoadingSetup] = React.useState(true);
  const [code, setCode] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [copiedSecret, setCopiedSecret] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [codeError, setCodeError] = React.useState<string | undefined>(undefined);
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();

  const setupStartedRef = React.useRef(false);
  const completionDtoRef = React.useRef<Partial<LoginResponseDto> | null>(null);
  const codeRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    return () => {
      setSetupData(null);
      setRecoveryCodes(null);
      setCode("");
      completionDtoRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    if (
      !recoveryCodes ||
      recoveryCodes.length === 0 ||
      acknowledged ||
      typeof window === "undefined"
    ) {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [recoveryCodes, acknowledged]);

  const loadSetup = React.useCallback(() => {
    const requestOptions =
      !isAuthenticatedMode && pendingState?.kind === "2fa_setup_pending"
        ? { headers: { Authorization: `Bearer ${pendingState.temporaryToken}` } }
        : undefined;

    setLoadingSetup(true);
    setFormError(null);
    clearCountdown();

    void authControllerSetup2Fa(requestOptions)
      .then((res) => {
        setSetupData({ secret: res.secret, uri: res.uri });
      })
      .catch((err) => {
        if (err instanceof ApiProblemError) {
          if (err.status === 401 && !isAuthenticatedMode) {
            setAuthNotice(t("errorSessionExpired"));
            clearPendingState();
            router.replace("/login");
            return;
          }
          const action = resolveErrorAction(err.status, err.problem.code);
          if (action.action === "SHOW_RATE_LIMIT" || err.status === 429) {
            startCountdown(err.retryAfter ?? 60);
            return;
          }
        }
        setFormError(tShared("errorGeneric"));
      })
      .finally(() => {
        setLoadingSetup(false);
      });
  }, [
    isAuthenticatedMode,
    pendingState,
    router,
    t,
    tShared,
    clearPendingState,
    setAuthNotice,
    clearCountdown,
    startCountdown,
  ]);

  const loadSetupRef = React.useRef(loadSetup);
  loadSetupRef.current = loadSetup;

  React.useEffect(() => {
    if (!isAuthenticatedMode && (!pendingState || pendingState.kind !== "2fa_setup_pending")) {
      if (!recoveryCodes) {
        router.replace("/login");
      }
      return;
    }
    if (setupStartedRef.current) return;
    setupStartedRef.current = true;
    loadSetupRef.current();
  }, [isAuthenticatedMode, pendingState, recoveryCodes, router]);

  const handleRetrySetup = () => {
    setupStartedRef.current = false;
    setupStartedRef.current = true;
    loadSetup();
  };

  if (
    !isAuthenticatedMode &&
    (!pendingState || pendingState.kind !== "2fa_setup_pending") &&
    !recoveryCodes
  ) {
    return null;
  }

  const handleCopySecret = async () => {
    if (!setupData?.secret || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      setFormError(t("errorCopyFailed"));
    }
  };

  const handleCopyCodes = async () => {
    if (!recoveryCodes || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setCopiedCodes(true);
      window.setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      setFormError(t("errorCopyFailed"));
    }
  };

  const handleDownloadCodes = () => {
    if (!recoveryCodes || typeof window === "undefined") return;
    const blob = new Blob([`${recoveryCodes.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "progresseye-recovery-codes.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  };

  const handleAcknowledgeAndContinue = () => {
    const completionDto = completionDtoRef.current;
    setSetupData(null);
    setRecoveryCodes(null);
    setCode("");
    completionDtoRef.current = null;

    if (isAuthenticatedMode) {
      onAuthenticatedComplete?.();
      return;
    }

    if (completionDto?.accessToken && completionDto.user) {
      applyLoginResponse(completionDto as LoginResponseDto);
    } else {
      clearPendingState();
    }
    router.push("/login");
  };

  if (recoveryCodes) {
    return (
      <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-sm">
        <div className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
          {t("badge")}
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
          {t("recoveryTitle")}
        </h1>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">{t("recoveryBody")}</p>

        {formError && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 px-3 py-2 text-sm text-[var(--color-danger)]"
          >
            {formError}
          </div>
        )}

        <ul
          className="mt-5 grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 font-mono text-sm text-[var(--color-text)]"
          aria-label={t("recoveryTitle")}
        >
          {recoveryCodes.map((rc) => (
            <li key={rc}>{rc}</li>
          ))}
        </ul>

        <div className="mt-4 flex gap-3">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => void handleCopyCodes()}
          >
            {copiedCodes ? t("copiedCodes") : t("copyCodes")}
          </Button>
          <Button type="button" variant="outline" className="flex-1" onClick={handleDownloadCodes}>
            {t("downloadCodes")}
          </Button>
        </div>

        <div className="mt-5 flex items-center gap-2.5">
          <Checkbox
            id="recovery-acknowledged"
            checked={acknowledged}
            onCheckedChange={(checked) => setAcknowledged(checked === true)}
          />
          <Label htmlFor="recovery-acknowledged" className="text-sm font-normal">
            {t("acknowledgeLabel")}
          </Label>
        </div>

        <Button
          type="button"
          className="mt-6 w-full"
          disabled={!acknowledged}
          onClick={handleAcknowledgeAndContinue}
        >
          {t("continueButton")}
        </Button>
      </div>
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const trimmedCode = code.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      setCodeError(t("codeInvalid"));
      codeRef.current?.focus();
      return;
    }
    setCodeError(undefined);

    if (!isAuthenticatedMode && (!pendingState || pendingState.kind !== "2fa_setup_pending")) {
      router.replace("/login");
      return;
    }

    setSubmitting(true);
    clearCountdown();
    try {
      const requestOptions =
        !isAuthenticatedMode && pendingState?.kind === "2fa_setup_pending"
          ? { headers: { Authorization: `Bearer ${pendingState.temporaryToken}` } }
          : undefined;

      const res = (await authControllerEnable2Fa(
        { code: trimmedCode },
        requestOptions,
      )) as unknown as { recoveryCodes?: string[] } & Partial<LoginResponseDto>;
      const codes = Array.isArray(res.recoveryCodes) ? res.recoveryCodes : [];
      if (codes.length === 0) {
        completionDtoRef.current = null;
        setFormError(t("errorMissingRecoveryCodes"));
        return;
      }
      completionDtoRef.current = res;
      setSetupData(null);
      setCode("");
      setRecoveryCodes(codes);
    } catch (err) {
      if (err instanceof ApiProblemError) {
        if (err.status === 401 && !isAuthenticatedMode) {
          setAuthNotice(t("errorSessionExpired"));
          clearPendingState();
          router.replace("/login");
          return;
        }
        const action = resolveErrorAction(err.status, err.problem.code);
        if (action.action === "SHOW_RATE_LIMIT" || err.status === 429) {
          startCountdown(err.retryAfter ?? 60);
        } else if (err.status === 400) {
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

      {loadingSetup ? (
        <p className="mt-6 text-sm text-[var(--color-text-muted)]" role="status">
          {t("loading")}
        </p>
      ) : setupData ? (
        <div className="mt-6 space-y-5">
          <div className="flex justify-center">
            <DynamicTotpQrCode uri={setupData.uri} label={t("qrLabel")} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="twofa-manual-secret">{t("manualSecretLabel")}</Label>
            <div className="flex gap-2">
              <Input
                id="twofa-manual-secret"
                readOnly
                value={setupData.secret}
                className="font-mono text-xs"
              />
              <Button type="button" variant="outline" onClick={() => void handleCopySecret()}>
                {copiedSecret ? t("copiedSecret") : t("copySecret")}
              </Button>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="twofa-setup-code">{t("codeLabel")}</Label>
              <Input
                ref={codeRef}
                id="twofa-setup-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={t("codePlaceholder")}
                aria-invalid={Boolean(codeError)}
                aria-describedby={codeError ? "twofa-setup-code-error" : undefined}
              />
              {codeError && (
                <p id="twofa-setup-code-error" className="text-xs font-medium text-destructive">
                  {codeError}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={submitting || retryAfterSeconds > 0}>
              {submitting ? t("submitting") : t("submit")}
            </Button>
          </form>
        </div>
      ) : (
        <div className="mt-6">
          <Button
            type="button"
            variant="outline"
            onClick={handleRetrySetup}
            disabled={retryAfterSeconds > 0}
          >
            {tShell("retry")}
          </Button>
        </div>
      )}

      <div className="mt-6 border-t border-[var(--color-border)] pt-4 text-center text-xs">
        <Link href="/login" className="text-[var(--color-brand)] hover:underline">
          {tShared("backToLogin")}
        </Link>
      </div>
    </div>
  );
}
