"use client";

import { AlertCircle, ArrowLeft, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import { useAuthControllerLogin } from "@/lib/api/generated/endpoints/authentication-sessions/authentication-sessions";
import { useAuth } from "@/lib/auth/auth-context";
import { normalizeAndValidateSlug, TENANT_SLUG_COOKIE } from "@/lib/auth/tenant-slug";

interface LoginFormProps {
  initialSchoolSlug?: string | null;
}

interface FieldErrors {
  schoolSlug?: string;
  email?: string;
  password?: string;
}

export function LoginForm({ initialSchoolSlug }: LoginFormProps) {
  const t = useTranslations("auth.login");
  const { status, user, pendingState, applyLoginResponse, clearPendingState, logout } = useAuth();
  const loginMutation = useAuthControllerLogin();

  const [schoolSlug, setSchoolSlug] = React.useState(initialSchoolSlug ?? "");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = React.useState<number>(0);

  const schoolSlugRef = React.useRef<HTMLInputElement>(null);
  const emailRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (retryAfterSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRetryAfterSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAfterSeconds]);

  const validateFields = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedSlug = schoolSlug.trim().toLowerCase();
    if (!trimmedSlug) {
      errors.schoolSlug = t("schoolSlugRequired");
    } else if (!normalizeAndValidateSlug(trimmedSlug)) {
      errors.schoolSlug = t("schoolSlugInvalid");
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = t("emailRequired");
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = t("emailInvalid");
    }

    if (!password) {
      errors.password = t("passwordRequired");
    }

    return errors;
  };

  const focusFirstError = (errors: FieldErrors) => {
    if (errors.schoolSlug) {
      schoolSlugRef.current?.focus();
    } else if (errors.email) {
      emailRef.current?.focus();
    } else if (errors.password) {
      passwordRef.current?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const errors = validateFields();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors);
      return;
    }

    const normalizedSlug = schoolSlug.trim().toLowerCase();
    try {
      const response = await loginMutation.mutateAsync({
        data: {
          schoolSlug: normalizedSlug,
          email: email.trim().toLowerCase(),
          password,
        },
      });
      const outcome = applyLoginResponse(response);
      if (outcome.kind === "authenticated") {
        // Persist last school slug non-sensitive preference cookie for future visits
        document.cookie = `${TENANT_SLUG_COOKIE}=${encodeURIComponent(normalizedSlug)}; Path=/; SameSite=Lax; Max-Age=2592000`;
        setPassword("");
      }
    } catch (err) {
      if (err instanceof ApiProblemError) {
        const resolved = resolveErrorAction(err.status, err.problem.code);
        if (resolved.action === "SHOW_RATE_LIMIT") {
          const wait = err.retryAfter && err.retryAfter > 0 ? err.retryAfter : 60;
          setRetryAfterSeconds(wait);
          setFormError(t("errorRateLimited", { seconds: wait }));
          return;
        }
        if (resolved.action === "SHOW_INVALID_CREDENTIALS") {
          setFormError(t("errorInvalidCredentials"));
          return;
        }
      }
      setFormError(t("errorGeneric"));
    }
  };

  if (status === "authenticated" && user) {
    return (
      <div className="w-full max-w-md p-8 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] shadow-[var(--shadow-e2)] space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-[var(--radius-lg)] bg-[var(--color-brand)]/10 text-[var(--color-brand)] flex items-center justify-center">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[var(--color-text)]">
              {t("signedInTitle")}
            </h1>
            <p className="text-sm text-[var(--color-text-muted)]">
              {t("signedInBody", {
                email: user.email,
                roles: user.roles.join(", ") || "member",
              })}
            </p>
          </div>
        </div>

        <Button type="button" variant="outline" className="w-full" onClick={() => void logout()}>
          {t("logoutButton")}
        </Button>
      </div>
    );
  }

  if (status === "pending" && pendingState) {
    const titleKey =
      pendingState.kind === "2fa_pending"
        ? "pending2faTitle"
        : pendingState.kind === "2fa_setup_pending"
          ? "pending2faSetupTitle"
          : "pendingPasswordTitle";
    const bodyKey =
      pendingState.kind === "2fa_pending"
        ? "pending2faBody"
        : pendingState.kind === "2fa_setup_pending"
          ? "pending2faSetupBody"
          : "pendingPasswordBody";

    return (
      <div
        role="status"
        className="w-full max-w-md p-8 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] shadow-[var(--shadow-e2)] space-y-6"
      >
        <div className="w-12 h-12 rounded-[var(--radius-xl)] bg-[var(--color-brand)]/10 text-[var(--color-brand)] flex items-center justify-center">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-[var(--color-text)]">
            {t(titleKey)}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">{t(bodyKey)}</p>
        </div>
        <Button type="button" variant="outline" className="w-full" onClick={clearPendingState}>
          {t("pendingBackToLogin")}
        </Button>
      </div>
    );
  }

  const displayedFormError =
    retryAfterSeconds > 0 ? t("errorRateLimited", { seconds: retryAfterSeconds }) : formError;

  return (
    <div className="w-full max-w-md p-8 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] shadow-[var(--shadow-e2)] space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--color-surface-subtle)] text-[var(--color-brand)]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{t("badge")}</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--color-text)]">
          {t("title")}
        </h1>
        <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">{t("subtitle")}</p>
      </div>

      {displayedFormError && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-start gap-2.5 p-3.5 rounded-[var(--radius-md)] border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 text-sm text-[var(--color-text)]"
        >
          {retryAfterSeconds > 0 ? (
            <Clock className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-danger)]" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-danger)]" />
          )}
          <span>{displayedFormError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="login-school-slug">{t("schoolSlugLabel")}</Label>
          <Input
            ref={schoolSlugRef}
            id="login-school-slug"
            name="schoolSlug"
            type="text"
            autoComplete="organization"
            placeholder={t("schoolSlugPlaceholder")}
            value={schoolSlug}
            onChange={(e) => setSchoolSlug(e.target.value)}
            aria-invalid={Boolean(fieldErrors.schoolSlug)}
            aria-describedby={
              fieldErrors.schoolSlug
                ? "login-school-slug-hint login-school-slug-error"
                : "login-school-slug-hint"
            }
          />
          <p id="login-school-slug-hint" className="text-xs text-[var(--color-text-muted)]">
            {t("schoolSlugHint")}
          </p>
          {fieldErrors.schoolSlug && (
            <p id="login-school-slug-error" className="text-xs text-[var(--color-danger)]">
              {fieldErrors.schoolSlug}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-email">{t("emailLabel")}</Label>
          <Input
            ref={emailRef}
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={t("emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
          />
          {fieldErrors.email && (
            <p id="login-email-error" className="text-xs text-[var(--color-danger)]">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-password">{t("passwordLabel")}</Label>
          <Input
            ref={passwordRef}
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder={t("passwordPlaceholder")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
          />
          {fieldErrors.password && (
            <p id="login-password-error" className="text-xs text-[var(--color-danger)]">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <Button
          type="submit"
          className="w-full"
          disabled={loginMutation.isPending || retryAfterSeconds > 0}
        >
          {loginMutation.isPending ? t("submitting") : t("submit")}
        </Button>
      </form>

      <div className="pt-2 border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
        <Link href="/" className="inline-flex items-center gap-1 hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t("backToHome")}</span>
        </Link>
        <Link href="/demo" className="text-[var(--color-brand)] hover:underline">
          {t("needDemo")}
        </Link>
      </div>
    </div>
  );
}
