"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { ApiProblemError } from "@/lib/api/client";
import { authControllerPasswordStrength } from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";

interface StrengthPayload {
  score?: number;
}

export function PasswordStrengthMeter({
  password,
  userInputs,
}: {
  password: string;
  userInputs?: string[];
}) {
  const t = useTranslations("auth.shared");
  const [score, setScore] = React.useState<number | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  React.useEffect(() => {
    if (!password || password.length < 8 || cooldownSeconds > 0) {
      if (!password || password.length < 8) {
        setScore(null);
      }
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setChecking(true);
      try {
        const res = (await authControllerPasswordStrength(
          { password, userInputs },
          undefined,
          controller.signal,
        )) as unknown as StrengthPayload | undefined;
        if (!controller.signal.aborted && typeof res?.score === "number") {
          setScore(res.score);
        }
      } catch (err) {
        if (!controller.signal.aborted && err instanceof ApiProblemError && err.status === 429) {
          setCooldownSeconds(err.retryAfter ?? 60);
        }
      } finally {
        if (!controller.signal.aborted) {
          setChecking(false);
        }
      }
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [password, userInputs, cooldownSeconds]);

  if (!password) {
    return null;
  }

  let label = t("strengthWeak");
  if (score !== null && score >= 3) {
    label = t("strengthStrong");
  } else if (score !== null && score >= 2) {
    label = t("strengthFair");
  }

  return (
    <div className="space-y-1 text-xs text-[var(--color-text-muted)]" aria-live="polite">
      {cooldownSeconds > 0 ? (
        <p role="status">{t("strengthRateLimited", { seconds: cooldownSeconds })}</p>
      ) : checking ? (
        <p>{t("strengthChecking")}</p>
      ) : score !== null ? (
        <p>
          {t("strengthLabel")}:{" "}
          <span className="font-medium text-[var(--color-text)]">{label}</span>
        </p>
      ) : null}
    </div>
  );
}
