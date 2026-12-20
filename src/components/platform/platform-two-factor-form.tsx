"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PlatformRecoveryCodesPanel } from "@/components/platform/platform-recovery-codes-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import {
  platformAuthControllerEnable2Fa,
  platformAuthControllerSetup2Fa,
  platformAuthControllerVerify2Fa,
} from "@/lib/api/generated/endpoints/platform-auth/platform-auth";
import type {
  Platform2FaEnableResponseDto,
  Platform2FaSetupResponseDto,
  Platform2FaVerifyResponseDto,
} from "@/lib/api/generated/model";
import { useRateLimitCountdown } from "@/lib/auth/use-rate-limit";
import {
  formatRemainingCountdown,
  useExpiryCountdown,
  usePlatformAuth,
} from "@/lib/platform/platform-auth-context";
import { mapPlatformApiError } from "@/lib/platform/platform-error-helpers";

const DynamicTotpQrCode = dynamic(() => import("@/components/auth/totp-qr-code"), {
  ssr: false,
});

export interface PlatformTwoFactorFormProps {
  initialSetupData?: Platform2FaSetupResponseDto | null;
  initialRecoveryCodes?: string[] | null;
  initialExpired?: boolean;
  disableAutoRedirect?: boolean;
}

export function PlatformTwoFactorForm({
  initialSetupData = null,
  initialRecoveryCodes = null,
  initialExpired = false,
  disableAutoRedirect = false,
}: PlatformTwoFactorFormProps = {}) {
  const isNonProd = process.env.NODE_ENV !== "production";
  const effectiveInitialSetupData = isNonProd ? initialSetupData : null;
  const effectiveInitialRecoveryCodes = isNonProd ? initialRecoveryCodes : null;
  const effectiveInitialExpired = isNonProd && initialExpired;
  const effectiveDisableRedirect = isNonProd && disableAutoRedirect;

  const t = useTranslations("app.platform.twoFactor");
  const router = useRouter();
  const { status, pendingState, completePlatform2Fa, expirePlatformSession } = usePlatformAuth();

  const isSetupMode = pendingState?.kind === "platform_2fa_setup_pending";
  const isChallengeMode = pendingState?.kind === "platform_2fa_pending";

  const [setupData, setSetupData] = React.useState<Platform2FaSetupResponseDto | null>(
    effectiveInitialSetupData,
  );
  const [loadingSetup, setLoadingSetup] = React.useState(
    isSetupMode &&
      !effectiveInitialSetupData &&
      !effectiveInitialRecoveryCodes &&
      !effectiveInitialExpired,
  );
  const [code, setCode] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(
    effectiveInitialRecoveryCodes,
  );
  const [expiredState, setExpiredState] = React.useState(effectiveInitialExpired);
  const [copiedSecret, setCopiedSecret] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [codeError, setCodeError] = React.useState<string | undefined>(undefined);
  const { retryAfterSeconds, startCountdown, clearCountdown } = useRateLimitCountdown();

  const setupStartedRef = React.useRef(false);
  const completionDtoRef = React.useRef<Platform2FaEnableResponseDto | null>(null);
  const codeRef = React.useRef<HTMLInputElement>(null);

  const handleWindowExpired = React.useCallback(() => {
    setExpiredState(true);
    expirePlatformSession(t("errorExpired"));
    if (!effectiveDisableRedirect) {
      router.replace("/platform/login");
    }
  }, [effectiveDisableRedirect, expirePlatformSession, t, router]);

  const { secondsRemaining } = useExpiryCountdown(
    !expiredState && pendingState && (isSetupMode || isChallengeMode)
      ? pendingState.expiresAtMs
      : null,
    handleWindowExpired,
  );

  React.useEffect(() => {
    return () => {
      completionDtoRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    if (
      !effectiveDisableRedirect &&
      status !== "authenticated" &&
      !isSetupMode &&
      !isChallengeMode &&
      !recoveryCodes &&
      !expiredState
    ) {
      router.replace("/platform/login");
    }
  }, [
    effectiveDisableRedirect,
    status,
    isSetupMode,
    isChallengeMode,
    recoveryCodes,
    expiredState,
    router,
  ]);

  const loadSetup = React.useCallback(() => {
    if (!pendingState || pendingState.kind !== "platform_2fa_setup_pending") {
      return;
    }
    setLoadingSetup(true);
    setFormError(null);
    clearCountdown();

    void platformAuthControllerSetup2Fa({
      headers: {
        Authorization: `Bearer ${pendingState.temporaryToken}`,
      },
    })
      .then((res) => {
        setSetupData(res);
      })
      .catch((err) => {
        if (err instanceof ApiProblemError) {
          if (err.status === 401) {
            handleWindowExpired();
            return;
          }
          const mapped = mapPlatformApiError(err, { isPlatformConsole: false });
          if (mapped.kind === "rate_limit") {
            startCountdown(mapped.retryAfter ?? 60);
            return;
          }
        }
        setFormError(t("errorExpired"));
      })
      .finally(() => {
        setLoadingSetup(false);
      });
  }, [pendingState, clearCountdown, handleWindowExpired, startCountdown, t]);

  React.useEffect(() => {
    if (!isSetupMode || expiredState || setupData || recoveryCodes || setupStartedRef.current) {
      return;
    }
    setupStartedRef.current = true;
    loadSetup();
  }, [isSetupMode, expiredState, setupData, recoveryCodes, loadSetup]);

  if (!expiredState && !isSetupMode && !isChallengeMode && !recoveryCodes) {
    return null;
  }

  if (recoveryCodes) {
    return (
      <PlatformRecoveryCodesPanel
        recoveryCodes={recoveryCodes}
        onAcknowledge={() => {
          const completion = completionDtoRef.current;
          setRecoveryCodes(null);
          setSetupData(null);
          setCode("");
          completionDtoRef.current = null;
          if (completion) {
            completePlatform2Fa(completion);
            if (!disableAutoRedirect) {
              router.push("/platform/schools");
            }
          }
        }}
      />
    );
  }

  const handleCopySecret = async () => {
    if (!setupData?.secret || typeof navigator === "undefined" || !navigator.clipboard) {
      setFormError(t("errorCopyFailed"));
      return;
    }
    try {
      setFormError(null);
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
    } catch {
      setFormError(t("errorCopyFailed"));
    }
  };

  const handleRetrySetup = () => {
    setupStartedRef.current = true;
    loadSetup();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    setFormError(null);
    const trimmedCode = code.trim();

    if (isSetupMode) {
      if (!/^\d{6}$/.test(trimmedCode)) {
        setCodeError(t("codeInvalid"));
        codeRef.current?.focus();
        return;
      }
    } else if (trimmedCode.length < 6 || trimmedCode.length > 16) {
      setCodeError(t("challengeCodeInvalid"));
      codeRef.current?.focus();
      return;
    }

    setCodeError(undefined);
    if (!pendingState) {
      handleWindowExpired();
      return;
    }

    if (Date.now() >= pendingState.expiresAtMs) {
      handleWindowExpired();
      return;
    }

    setSubmitting(true);
    clearCountdown();
    try {
      if (pendingState.kind === "platform_2fa_setup_pending") {
        const res = await platformAuthControllerEnable2Fa(
          { code: trimmedCode },
          {
            headers: {
              Authorization: `Bearer ${pendingState.temporaryToken}`,
            },
          },
        );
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
      } else if (pendingState.kind === "platform_2fa_pending") {
        const res: Platform2FaVerifyResponseDto = await platformAuthControllerVerify2Fa(
          { code: trimmedCode },
          {
            headers: {
              Authorization: `Bearer ${pendingState.temporaryToken}`,
            },
          },
        );
        setCode("");
        completePlatform2Fa(res);
        router.push("/platform/schools");
      }
    } catch (err) {
      if (err instanceof ApiProblemError) {
        const mapped = mapPlatformApiError(err, { isPlatformConsole: false });
        if (mapped.kind === "rate_limit") {
          startCountdown(mapped.retryAfter ?? 60);
        } else if (err.status === 401) {
          if (isSetupMode || Date.now() >= pendingState.expiresAtMs) {
            handleWindowExpired();
            return;
          }
          // Platform verify2Fa returns 401 UNAUTHORIZED (no Retry-After) for wrong code or 5-attempt lockout
          setFormError(t("errorInvalidCode"));
        } else {
          setFormError(t("errorInvalidCode"));
        }
      } else {
        setFormError(t("errorInvalidCode"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isNearExpiry = secondsRemaining > 0 && secondsRemaining <= 60;

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center rounded-full border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] px-3 py-1 text-xs font-medium text-[var(--color-badge-info-text)]">
          {isSetupMode ? t("setupBadge") : t("challengeBadge")}
        </div>
        {!expiredState && secondsRemaining > 0 && (
          <span
            className={
              isNearExpiry
                ? "rounded-full border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--color-badge-warning-text)]"
                : "font-mono text-xs text-[var(--color-text-muted)]"
            }
            data-testid="platform-2fa-countdown"
          >
            {t("windowRemaining", { time: formatRemainingCountdown(secondsRemaining) })}
          </span>
        )}
      </div>

      <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-[var(--color-text)]">
        {isSetupMode ? t("setupTitle") : t("challengeTitle")}
      </h1>
      <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">
        {isSetupMode ? t("setupSubtitle") : t("challengeSubtitle")}
      </p>

      {expiredState ? (
        <div className="mt-6 space-y-4">
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-[var(--radius-md)] border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-4 py-3 text-sm text-[var(--color-badge-warning-text)]"
          >
            {t("errorExpired")}
          </div>
          <Button
            type="button"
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
        </div>
      ) : (
        <>
          {(formError || retryAfterSeconds > 0) && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 rounded-[var(--radius-md)] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-[var(--color-danger-text)]"
            >
              {retryAfterSeconds > 0 ? t("errorExpired") : formError}
            </div>
          )}

          {isSetupMode && loadingSetup && (
            <p className="mt-6 text-sm text-[var(--color-text-muted)]">{t("loadingSetup")}</p>
          )}

          {isSetupMode && !loadingSetup && !setupData && (
            <div className="mt-6 space-y-3">
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                onClick={handleRetrySetup}
              >
                {t("retrySetupButton")}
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
            </div>
          )}

          {((isSetupMode && setupData) || isChallengeMode) && (
            <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
              {isSetupMode && setupData && (
                <div className="space-y-4">
                  <div className="flex justify-center">
                    <DynamicTotpQrCode uri={setupData.uri} label={t("qrLabel")} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="platform-manual-secret">{t("manualSecretLabel")}</Label>
                    <div className="flex gap-2">
                      <Input
                        id="platform-manual-secret"
                        value={setupData.secret}
                        readOnly
                        className="font-mono text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 shrink-0"
                        onClick={() => void handleCopySecret()}
                      >
                        {copiedSecret ? t("copiedSecret") : t("copySecret")}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="platform-2fa-code">
                  {isSetupMode ? t("codeLabel") : t("challengeCodeLabel")}
                </Label>
                <Input
                  ref={codeRef}
                  id="platform-2fa-code"
                  name="code"
                  type="text"
                  inputMode={isSetupMode ? "numeric" : "text"}
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (codeError) setCodeError(undefined);
                  }}
                  aria-invalid={Boolean(codeError)}
                  aria-describedby={codeError ? "platform-2fa-code-error" : undefined}
                />
                {codeError && (
                  <p
                    id="platform-2fa-code-error"
                    className="text-xs font-medium text-[var(--color-danger-text)]"
                  >
                    {codeError}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="h-11 w-full"
                disabled={submitting || retryAfterSeconds > 0}
              >
                {submitting
                  ? t("verifyingButton")
                  : isSetupMode
                    ? t("enableButton")
                    : t("verifyButton")}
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
          )}
        </>
      )}
    </div>
  );
}
