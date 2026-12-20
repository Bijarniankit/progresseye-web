"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export interface PlatformRecoveryCodesPanelProps {
  recoveryCodes: string[];
  onAcknowledge: () => void;
  downloadFilename?: string;
}

/**
 * Shared one-time recovery codes presentation component for platform 2FA enrollment.
 * Never persists codes to storage, guards navigation via beforeunload until acknowledged,
 * revokes Blob download URLs on timeout, and clears local state on acknowledgement/unmount.
 */
export function PlatformRecoveryCodesPanel({
  recoveryCodes,
  onAcknowledge,
  downloadFilename = "progresseye-platform-recovery-codes.txt",
}: PlatformRecoveryCodesPanelProps) {
  const t = useTranslations("app.platform.twoFactor");
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);
  const [copyError, setCopyError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (recoveryCodes.length === 0 || acknowledged || typeof window === "undefined") {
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

  React.useEffect(() => {
    return () => {
      setAcknowledged(false);
      setCopiedCodes(false);
      setCopyError(null);
    };
  }, []);

  const handleCopyCodes = async () => {
    if (recoveryCodes.length === 0 || typeof navigator === "undefined" || !navigator.clipboard) {
      setCopyError(t("errorCopyFailed"));
      return;
    }
    try {
      setCopyError(null);
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setCopiedCodes(true);
    } catch {
      setCopyError(t("errorCopyFailed"));
    }
  };

  const handleDownloadCodes = () => {
    if (recoveryCodes.length === 0 || typeof window === "undefined") return;
    const blob = new Blob([`${recoveryCodes.join("\n")}\n`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  };

  return (
    <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-sm sm:p-8">
      <div className="inline-flex items-center rounded-full border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-3 py-1 text-xs font-medium text-[var(--color-badge-warning-text)]">
        {t("setupBadge")}
      </div>
      <h1 className="mt-3 font-display text-2xl font-bold text-[var(--color-text)]">
        {t("recoveryTitle")}
      </h1>
      <p className="mt-2 text-sm text-[var(--color-text-muted)]">{t("recoveryBody")}</p>

      {copyError && (
        <div
          role="alert"
          className="mt-4 rounded-[var(--radius-md)] border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-[var(--color-danger-text)]"
        >
          {copyError}
        </div>
      )}

      <ul
        className="mt-5 grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4 font-mono text-sm text-[var(--color-text)]"
        aria-label={t("recoveryTitle")}
      >
        {recoveryCodes.map((rc) => (
          <li key={rc}>{rc}</li>
        ))}
      </ul>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full sm:w-auto sm:flex-1"
          onClick={() => void handleCopyCodes()}
        >
          {copiedCodes ? t("copiedCodes") : t("copyCodes")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full sm:w-auto sm:flex-1"
          onClick={handleDownloadCodes}
        >
          {t("downloadCodes")}
        </Button>
      </div>

      <div className="mt-5 flex items-start gap-3">
        <Checkbox
          id="platform-recovery-acknowledged"
          checked={acknowledged}
          onCheckedChange={(checked) => setAcknowledged(checked === true)}
          className="mt-0.5"
        />
        <Label
          htmlFor="platform-recovery-acknowledged"
          className="text-sm font-normal leading-snug"
        >
          {t("acknowledgeLabel")}
        </Label>
      </div>

      <Button
        type="button"
        className="mt-6 h-11 w-full"
        disabled={!acknowledged}
        onClick={() => {
          setAcknowledged(false);
          setCopiedCodes(false);
          setCopyError(null);
          onAcknowledge();
        }}
      >
        {t("continueButton")}
      </Button>
    </div>
  );
}
