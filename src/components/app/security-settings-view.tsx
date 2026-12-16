"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, ShieldCheck, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter";
import { TwoFactorSetupForm } from "@/components/auth/two-factor-setup-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiProblemError } from "@/lib/api/client";
import {
  authControllerChangePassword,
  authControllerDisable2Fa,
  authControllerGetSessions,
  authControllerRegenerateRecoveryCodes,
  authControllerRevokeSession,
  getAuthControllerGetSessionsQueryKey,
} from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import type { SessionListDto } from "@/lib/api/generated/model";
import { useAuth } from "@/lib/auth/auth-context";

type SessionRow = SessionListDto["sessions"][number];

export function SecuritySettingsView() {
  const t = useTranslations("app.security");
  const tSetup = useTranslations("auth.twoFactorSetup");
  const tShared = useTranslations("auth.shared");
  const tShell = useTranslations("app.shell");

  const queryClient = useQueryClient();
  const { user, logout, logoutAll } = useAuth();
  const { refetchWorkspace } = useAppWorkspace();

  // --- Change Password State ---
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [pwErrors, setPwErrors] = React.useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [pwFormError, setPwFormError] = React.useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = React.useState<string | null>(null);
  const [pwSubmitting, setPwSubmitting] = React.useState(false);

  const currentPwRef = React.useRef<HTMLInputElement>(null);
  const newPwRef = React.useRef<HTMLInputElement>(null);
  const confirmPwRef = React.useRef<HTMLInputElement>(null);

  // --- Active Sessions Query ---
  const sessionsQuery = useQuery({
    queryKey: getAuthControllerGetSessionsQueryKey(),
    queryFn: ({ signal }) => authControllerGetSessions(undefined, signal),
    retry: false,
  });

  const [sessionToRevoke, setSessionToRevoke] = React.useState<SessionRow | null>(null);
  const [revokingSession, setRevokingSession] = React.useState(false);
  const [sessionBanner, setSessionBanner] = React.useState<string | null>(null);
  const [logoutAllConfirmOpen, setLogoutAllConfirmOpen] = React.useState(false);
  const [loggingOutAll, setLoggingOutAll] = React.useState(false);

  // --- 2FA Disable & Regenerate State ---
  const [regenPassword, setRegenPassword] = React.useState("");
  const [regenConfirmOpen, setRegenConfirmOpen] = React.useState(false);
  const [regenSubmitting, setRegenSubmitting] = React.useState(false);
  const [regenError, setRegenError] = React.useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [recoveryAcknowledged, setRecoveryAcknowledged] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);

  const [disablePassword, setDisablePassword] = React.useState("");
  const [disableCode, setDisableCode] = React.useState("");
  const [disableConfirmOpen, setDisableConfirmOpen] = React.useState(false);
  const [disableSubmitting, setDisableSubmitting] = React.useState(false);
  const [disableError, setDisableError] = React.useState<string | null>(null);
  const [disableSuccess, setDisableSuccess] = React.useState<string | null>(null);

  React.useEffect(() => {
    return () => {
      setRecoveryCodes(null);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setRegenPassword("");
      setDisablePassword("");
      setDisableCode("");
    };
  }, []);

  React.useEffect(() => {
    if (
      !recoveryCodes ||
      recoveryCodes.length === 0 ||
      recoveryAcknowledged ||
      typeof window === "undefined"
    ) {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [recoveryCodes, recoveryAcknowledged]);

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPwFormError(null);
    setPwSuccess(null);

    const errors: {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    } = {};

    if (!currentPassword) {
      errors.currentPassword = t("currentPasswordRequired");
    }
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

    setPwErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.currentPassword) currentPwRef.current?.focus();
      else if (errors.newPassword) newPwRef.current?.focus();
      else if (errors.confirmPassword) confirmPwRef.current?.focus();
      return;
    }

    setPwSubmitting(true);
    try {
      await authControllerChangePassword({
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwSuccess(t("passwordUpdated"));
      await queryClient.invalidateQueries({ queryKey: getAuthControllerGetSessionsQueryKey() });
    } catch (err) {
      if (err instanceof ApiProblemError && err.status === 401) {
        setPwFormError(t("passwordErrorInvalid"));
      } else if (err instanceof ApiProblemError && err.problem.detail) {
        setPwFormError(err.problem.detail);
      } else {
        setPwFormError(t("errorGeneric"));
      }
    } finally {
      setPwSubmitting(false);
    }
  };

  const handleConfirmRevokeSession = async () => {
    if (!sessionToRevoke) return;
    const revokingCurrent = sessionToRevoke.isCurrent;
    setRevokingSession(true);
    setSessionBanner(null);
    try {
      await authControllerRevokeSession(sessionToRevoke.id);
      setSessionToRevoke(null);
      if (revokingCurrent) {
        await logout();
        return;
      }
      setSessionBanner(t("sessionRevoked"));
      await queryClient.invalidateQueries({ queryKey: getAuthControllerGetSessionsQueryKey() });
    } catch {
      setSessionBanner(t("errorGeneric"));
    } finally {
      setRevokingSession(false);
    }
  };

  const handleConfirmRegenerate = async () => {
    setRegenError(null);
    if (!regenPassword) {
      setRegenError(t("currentPasswordRequired"));
      setRegenConfirmOpen(false);
      return;
    }
    setRegenSubmitting(true);
    try {
      const res = await authControllerRegenerateRecoveryCodes({ password: regenPassword });
      const codes = Array.isArray(res.recoveryCodes) ? res.recoveryCodes : [];
      if (codes.length === 0) {
        setRegenError(tSetup("errorMissingRecoveryCodes"));
        return;
      }
      setRegenPassword("");
      setRecoveryAcknowledged(false);
      setRecoveryCodes(codes);
      setRegenConfirmOpen(false);
      await queryClient.invalidateQueries({ queryKey: getAuthControllerGetSessionsQueryKey() });
    } catch (err) {
      setRegenConfirmOpen(false);
      if (err instanceof ApiProblemError && err.status === 401) {
        setRegenError(t("passwordErrorInvalid"));
      } else {
        setRegenError(t("errorGeneric"));
      }
    } finally {
      setRegenSubmitting(false);
    }
  };

  const handleCopyCodes = async () => {
    if (!recoveryCodes || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setCopiedCodes(true);
      window.setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      setRegenError(tSetup("errorCopyFailed"));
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

  const handleConfirmDisable2Fa = async () => {
    setDisableError(null);
    setDisableSuccess(null);
    if (!disablePassword) {
      setDisableError(t("currentPasswordRequired"));
      setDisableConfirmOpen(false);
      return;
    }
    if (!/^\d{6}$/.test(disableCode.trim())) {
      setDisableError(t("totpCodeInvalid"));
      setDisableConfirmOpen(false);
      return;
    }

    setDisableSubmitting(true);
    try {
      await authControllerDisable2Fa({
        password: disablePassword,
        code: disableCode.trim(),
      });
      setDisablePassword("");
      setDisableCode("");
      setDisableConfirmOpen(false);
      setDisableSuccess(t("disable2FaSuccess"));
      await refetchWorkspace();
      await queryClient.invalidateQueries({ queryKey: getAuthControllerGetSessionsQueryKey() });
    } catch (err) {
      setDisableConfirmOpen(false);
      if (err instanceof ApiProblemError && err.status === 401) {
        setDisableError(t("passwordErrorInvalid"));
      } else if (err instanceof ApiProblemError && err.status === 400) {
        setDisableError(t("totpCodeInvalid"));
      } else {
        setDisableError(t("errorGeneric"));
      }
    } finally {
      setDisableSubmitting(false);
    }
  };

  const sessions = sessionsQuery.data?.sessions ?? [];
  const isTwoFactorEnabled = user?.isTwoFactorEnabled === true;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--color-text)]">
          {t("title")}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>
      </div>

      {/* 1. Change Password */}
      <section
        aria-labelledby="change-password-heading"
        className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)]"
      >
        <h3
          id="change-password-heading"
          className="font-display text-lg font-semibold text-[var(--color-text)]"
        >
          {t("passwordTitle")}
        </h3>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t("passwordBody")}</p>

        {pwFormError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-status-danger)]/40 bg-[var(--color-status-danger)]/10 p-3 text-sm text-[var(--color-text)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-status-danger)]" />
            <span>{pwFormError}</span>
          </div>
        )}
        {pwSuccess && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 text-sm text-[var(--color-text)]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-brand)]" />
            <span>{pwSuccess}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} noValidate className="mt-5 max-w-md space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="security-current-password">{t("currentPasswordLabel")}</Label>
            <Input
              ref={currentPwRef}
              id="security-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              aria-invalid={Boolean(pwErrors.currentPassword)}
              aria-describedby={
                pwErrors.currentPassword ? "security-current-password-error" : undefined
              }
            />
            {pwErrors.currentPassword && (
              <p
                id="security-current-password-error"
                className="text-xs font-medium text-[var(--color-status-danger)]"
              >
                {pwErrors.currentPassword}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="security-new-password">{tShared("passwordLabel")}</Label>
            <Input
              ref={newPwRef}
              id="security-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              aria-invalid={Boolean(pwErrors.newPassword)}
              aria-describedby={
                pwErrors.newPassword ? "security-new-password-error" : "security-new-password-hint"
              }
            />
            <p id="security-new-password-hint" className="text-xs text-[var(--color-text-muted)]">
              {tShared("passwordHint")}
            </p>
            <PasswordStrengthMeter
              password={newPassword}
              userInputs={user?.email ? [user.email] : undefined}
            />
            {pwErrors.newPassword && (
              <p
                id="security-new-password-error"
                className="text-xs font-medium text-[var(--color-status-danger)]"
              >
                {pwErrors.newPassword}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="security-confirm-password">{tShared("confirmPasswordLabel")}</Label>
            <Input
              ref={confirmPwRef}
              id="security-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              aria-invalid={Boolean(pwErrors.confirmPassword)}
              aria-describedby={
                pwErrors.confirmPassword ? "security-confirm-password-error" : undefined
              }
            />
            {pwErrors.confirmPassword && (
              <p
                id="security-confirm-password-error"
                className="text-xs font-medium text-[var(--color-status-danger)]"
              >
                {pwErrors.confirmPassword}
              </p>
            )}
          </div>

          <Button type="submit" disabled={pwSubmitting}>
            {pwSubmitting ? t("updatingPassword") : t("updatePasswordButton")}
          </Button>
        </form>
      </section>

      {/* 2. Active Sessions */}
      <section
        aria-labelledby="active-sessions-heading"
        className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)]"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3
              id="active-sessions-heading"
              className="font-display text-lg font-semibold text-[var(--color-text)]"
            >
              {t("sessionsTitle")}
            </h3>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t("sessionsBody")}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLogoutAllConfirmOpen(true)}
          >
            {tShell("signOutEverywhere")}
          </Button>
        </div>

        {sessionBanner && (
          <div
            role="status"
            className="mt-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-xs text-[var(--color-text)]"
          >
            {sessionBanner}
          </div>
        )}

        <div className="mt-5 space-y-3">
          {sessionsQuery.isLoading && (
            <div role="status" aria-label={t("sessionsLoading")} className="space-y-3">
              <Skeleton className="h-20 w-full rounded-[var(--radius-md)]" />
              <Skeleton className="h-20 w-full rounded-[var(--radius-md)]" />
            </div>
          )}

          {sessionsQuery.isError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4 text-sm"
            >
              <span>{t("sessionsError")}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void sessionsQuery.refetch()}
              >
                {tShell("retry")}
              </Button>
            </div>
          )}

          {!sessionsQuery.isLoading && !sessionsQuery.isError && sessions.length === 0 && (
            <p className="text-sm text-[var(--color-text-muted)]">{t("sessionsEmpty")}</p>
          )}

          {sessions.map((session) => (
            <div
              key={session.id}
              data-session-id={session.id}
              className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-[var(--color-text)] uppercase">
                    {session.clientType}
                  </span>
                  {session.isCurrent && (
                    <span className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-card)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-brand)]">
                      {t("currentSessionBadge")}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--color-text-muted)] break-all">
                  {t("ipLabel")}: {session.ipAddress ?? t("unknownField")}
                </p>
                <p className="text-xs text-[var(--color-text-muted)] break-all">
                  {t("userAgentLabel")}: {session.userAgent ?? t("unknownField")}
                </p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {t("createdAtLabel")}: {session.createdAt} · {t("expiresAtLabel")}:{" "}
                  {session.expiresAt}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSessionToRevoke(session)}
                className="shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t("revokeButton")}</span>
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Two-Factor Authentication */}
      <section
        aria-labelledby="twofa-settings-heading"
        className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)] space-y-6"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--color-brand)]" />
            <h3
              id="twofa-settings-heading"
              className="font-display text-lg font-semibold text-[var(--color-text)]"
            >
              {t("twoFactorTitle")}
            </h3>
          </div>
          <p className="text-sm text-[var(--color-text-muted)]">
            {isTwoFactorEnabled ? t("twoFactorEnabledBody") : t("twoFactorDisabledBody")}
          </p>
        </div>

        {disableSuccess && (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 text-sm text-[var(--color-text)]"
          >
            {disableSuccess}
          </div>
        )}

        {!isTwoFactorEnabled ? (
          <TwoFactorSetupForm
            mode="authenticated"
            onAuthenticatedComplete={() => {
              void refetchWorkspace();
            }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Regenerate Recovery Codes */}
            <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-5 space-y-4">
              <div>
                <h4 className="font-display text-base font-semibold text-[var(--color-text)]">
                  {t("regenerateTitle")}
                </h4>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t("regenerateBody")}</p>
              </div>

              {regenError && (
                <p role="alert" className="text-xs font-medium text-[var(--color-status-danger)]">
                  {regenError}
                </p>
              )}

              {recoveryCodes ? (
                <div className="space-y-4">
                  <ul
                    className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-3 font-mono text-xs text-[var(--color-text)]"
                    aria-label={tSetup("recoveryTitle")}
                  >
                    {recoveryCodes.map((rc) => (
                      <li key={rc}>{rc}</li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleCopyCodes()}
                    >
                      {copiedCodes ? tSetup("copiedCodes") : tSetup("copyCodes")}
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handleDownloadCodes}>
                      {tSetup("downloadCodes")}
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="security-recovery-ack"
                      checked={recoveryAcknowledged}
                      onCheckedChange={(checked) => setRecoveryAcknowledged(checked === true)}
                    />
                    <Label htmlFor="security-recovery-ack" className="text-xs font-normal">
                      {tSetup("acknowledgeLabel")}
                    </Label>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!recoveryAcknowledged}
                    onClick={() => {
                      setRecoveryCodes(null);
                      setRecoveryAcknowledged(false);
                    }}
                  >
                    {tSetup("continueButton")}
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="regen-password">{t("currentPasswordLabel")}</Label>
                    <Input
                      id="regen-password"
                      type="password"
                      autoComplete="current-password"
                      value={regenPassword}
                      onChange={(e) => setRegenPassword(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRegenError(null);
                      if (!regenPassword) {
                        setRegenError(t("currentPasswordRequired"));
                        return;
                      }
                      setRegenConfirmOpen(true);
                    }}
                  >
                    {t("regenerateButton")}
                  </Button>
                </div>
              )}
            </div>

            {/* Disable 2FA */}
            <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-5 space-y-4">
              <div>
                <h4 className="font-display text-base font-semibold text-[var(--color-text)]">
                  {t("disable2FaButton")}
                </h4>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t("disable2FaBody")}</p>
              </div>

              {disableError && (
                <p role="alert" className="text-xs font-medium text-[var(--color-status-danger)]">
                  {disableError}
                </p>
              )}

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="disable-2fa-password">{t("currentPasswordLabel")}</Label>
                  <Input
                    id="disable-2fa-password"
                    type="password"
                    autoComplete="current-password"
                    value={disablePassword}
                    onChange={(e) => setDisablePassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="disable-2fa-code">{t("totpCodeLabel")}</Label>
                  <Input
                    id="disable-2fa-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setDisableError(null);
                    if (!disablePassword) {
                      setDisableError(t("currentPasswordRequired"));
                      return;
                    }
                    if (!/^\d{6}$/.test(disableCode.trim())) {
                      setDisableError(t("totpCodeInvalid"));
                      return;
                    }
                    setDisableConfirmOpen(true);
                  }}
                >
                  {t("disable2FaButton")}
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Confirm Revoke Session Dialog */}
      <Dialog
        open={Boolean(sessionToRevoke)}
        onOpenChange={(open) => {
          if (!open) setSessionToRevoke(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {sessionToRevoke?.isCurrent ? t("revokeCurrentTitle") : t("revokeOtherTitle")}
            </DialogTitle>
            <DialogDescription>
              {sessionToRevoke?.isCurrent ? t("revokeCurrentBody") : t("revokeOtherBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSessionToRevoke(null)}
              disabled={revokingSession}
            >
              {tShell("cancelAction")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={revokingSession}
              onClick={() => void handleConfirmRevokeSession()}
            >
              {tShell("confirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Regenerate Recovery Codes Dialog */}
      <Dialog open={regenConfirmOpen} onOpenChange={setRegenConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("regenerateConfirmTitle")}</DialogTitle>
            <DialogDescription>{t("regenerateConfirmBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRegenConfirmOpen(false)}
              disabled={regenSubmitting}
            >
              {tShell("cancelAction")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={regenSubmitting}
              onClick={() => void handleConfirmRegenerate()}
            >
              {tShell("confirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Disable 2FA Dialog */}
      <Dialog open={disableConfirmOpen} onOpenChange={setDisableConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("disable2FaTitle")}</DialogTitle>
            <DialogDescription>{t("disable2FaBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDisableConfirmOpen(false)}
              disabled={disableSubmitting}
            >
              {tShell("cancelAction")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={disableSubmitting}
              onClick={() => void handleConfirmDisable2Fa()}
            >
              {tShell("confirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Logout Everywhere Dialog */}
      <Dialog open={logoutAllConfirmOpen} onOpenChange={setLogoutAllConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tShell("signOutEverywhereTitle")}</DialogTitle>
            <DialogDescription>{tShell("signOutEverywhereBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLogoutAllConfirmOpen(false)}
              disabled={loggingOutAll}
            >
              {tShell("cancelAction")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={loggingOutAll}
              onClick={async () => {
                setLoggingOutAll(true);
                try {
                  await logoutAll();
                } finally {
                  setLoggingOutAll(false);
                  setLogoutAllConfirmOpen(false);
                }
              }}
            >
              {tShell("confirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
