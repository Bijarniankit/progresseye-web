"use client";

import { Building2, MailPlus, Plus, RefreshCw, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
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
import {
  type CreatePrincipalInviteDto,
  type CreateSchoolDto,
  type PlatformPrincipalInviteResponseDto,
  type PlatformReseedRolesResponseDto,
  type PlatformSchoolListResponseDtoItemsItem,
  PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
  type PlatformToggleFeatureResponseDto,
} from "@/lib/api/generated/model";
import type { PlatformProvisionDraft } from "@/lib/platform/platform-auth-context";
import type { PlatformMappedError } from "@/lib/platform/platform-error-helpers";

export const CANONICAL_PLATFORM_FEATURE_KEYS: readonly PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey[] =
  Object.values(PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey);

export interface PlatformSchoolsWorkspaceProps {
  schools: readonly PlatformSchoolListResponseDtoItemsItem[];
  total: number;
  page: number;
  limit: number;
  search: string;
  loading?: boolean;
  accessDenied?: boolean;
  actionError?: PlatformMappedError | null;
  actionSuccess?: string | null;
  provisionDraft?: PlatformProvisionDraft | null;
  onProvisionDraftChange?: (draft: PlatformProvisionDraft | null) => void;
  onSearchChange: (value: string) => void;
  onPageChange: (nextPage: number) => void;
  onProvisionSchool: (dto: CreateSchoolDto) => Promise<void>;
  onToggleFeature: (
    schoolId: string,
    featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
    isEnabled: boolean,
  ) => Promise<PlatformToggleFeatureResponseDto | undefined>;
  onInvitePrincipal: (
    schoolId: string,
    dto: CreatePrincipalInviteDto,
  ) => Promise<PlatformPrincipalInviteResponseDto>;
  onReseedRoles: (schoolId: string) => Promise<PlatformReseedRolesResponseDto>;
  onRefetchSchools: () => Promise<void>;
  initialPreviewModal?:
    | "provision"
    | "feature_confirm"
    | "invite"
    | "invite_confirm"
    | "reseed_confirm"
    | null;
  initialInviteConfirmation?: PlatformPrincipalInviteResponseDto | null;
  initialTogglingKey?: string | null;
}

export function PlatformSchoolsWorkspace({
  schools,
  total,
  page,
  limit,
  search,
  loading = false,
  accessDenied = false,
  actionError = null,
  actionSuccess = null,
  provisionDraft = null,
  onProvisionDraftChange,
  onSearchChange,
  onPageChange,
  onProvisionSchool,
  onToggleFeature,
  onInvitePrincipal,
  onReseedRoles,
  onRefetchSchools,
  initialPreviewModal = null,
  initialInviteConfirmation = null,
  initialTogglingKey = null,
}: PlatformSchoolsWorkspaceProps) {
  const isNonProd = process.env.NODE_ENV !== "production";
  const effectivePreviewModal = isNonProd ? initialPreviewModal : null;
  const effectiveInviteConfirmation = isNonProd ? initialInviteConfirmation : null;
  const effectiveTogglingKey = isNonProd ? initialTogglingKey : null;
  const t = useTranslations("app.platform.schools");

  const [provisionOpen, setProvisionOpen] = React.useState(effectivePreviewModal === "provision");
  const [provisionName, setProvisionName] = React.useState(provisionDraft?.name ?? "");
  const [provisionSlug, setProvisionSlug] = React.useState(provisionDraft?.slug ?? "");
  const [provisionPlan, setProvisionPlan] = React.useState(provisionDraft?.planSlug ?? "");
  const [provisionFieldErrors, setProvisionFieldErrors] = React.useState<{
    name?: string;
    slug?: string;
    planSlug?: string;
  }>({});
  const [provisionSubmitting, setProvisionSubmitting] = React.useState(false);

  const [pendingToggle, setPendingToggle] = React.useState<{
    school: PlatformSchoolListResponseDtoItemsItem;
    featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey;
    nextEnabled: boolean;
  } | null>(() =>
    effectivePreviewModal === "feature_confirm" && schools[0]
      ? {
          school: schools[0],
          featureKey:
            PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.biometric_attendance,
          nextEnabled: !(
            schools[0].features.find(
              (f) =>
                f.featureKey ===
                PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.biometric_attendance,
            )?.isEnabled ?? false
          ),
        }
      : null,
  );
  const [togglingKey, setTogglingKey] = React.useState<string | null>(effectiveTogglingKey);

  const [inviteTarget, setInviteTarget] =
    React.useState<PlatformSchoolListResponseDtoItemsItem | null>(
      (effectivePreviewModal === "invite" || effectivePreviewModal === "invite_confirm") &&
        schools[0]
        ? schools[0]
        : null,
    );
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteFirstName, setInviteFirstName] = React.useState("");
  const [inviteLastName, setInviteLastName] = React.useState("");
  const [inviteEmailError, setInviteEmailError] = React.useState<string | undefined>(undefined);
  const [inviteSubmitting, setInviteSubmitting] = React.useState(false);
  const [inviteConfirmation, setInviteConfirmation] =
    React.useState<PlatformPrincipalInviteResponseDto | null>(effectiveInviteConfirmation);

  const [reseedTarget, setReseedTarget] =
    React.useState<PlatformSchoolListResponseDtoItemsItem | null>(
      effectivePreviewModal === "reseed_confirm" && schools[0] ? schools[0] : null,
    );
  const [reseedSubmitting, setReseedSubmitting] = React.useState(false);

  const [localError, setLocalError] = React.useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (provisionDraft) {
      setProvisionName(provisionDraft.name);
      setProvisionSlug(provisionDraft.slug);
      setProvisionPlan(provisionDraft.planSlug);
    }
  }, [provisionDraft]);

  React.useEffect(() => {
    if (!actionError) return;
    if (actionError.kind === "conflict") {
      setLocalError(t("errorConflict"));
    } else if (actionError.kind === "not_found") {
      setLocalError(t("errorNotFound"));
    } else if (actionError.kind === "validation") {
      const paramReasons = Object.values(actionError.fieldErrors).filter(Boolean);
      setLocalError(
        paramReasons.length > 0
          ? `${t("errorValidation")} ${paramReasons.join(" ")}`
          : t("errorValidation"),
      );
      setProvisionFieldErrors({
        name: actionError.fieldErrors.name,
        slug: actionError.fieldErrors.slug,
        planSlug: actionError.fieldErrors.planSlug,
      });
    } else if (actionError.kind === "rate_limit") {
      setLocalError(t("errorRateLimited", { seconds: actionError.retryAfter ?? 60 }));
    } else if (actionError.kind !== "access_denied") {
      setLocalError(t("errorGeneric"));
    }
  }, [actionError, t]);

  const featureLabel = (
    key: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
  ): string => {
    return t(`featureKeys.${key}`);
  };

  const syncProvisionDraft = (next: { name: string; slug: string; planSlug: string }) => {
    onProvisionDraftChange?.(next.name || next.slug || next.planSlug ? next : null);
  };

  const handleProvisionSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);

    const errors: { name?: string; slug?: string } = {};
    if (!provisionName.trim()) {
      errors.name = t("provisionNameRequired");
    }
    if (!provisionSlug.trim()) {
      errors.slug = t("provisionSlugRequired");
    }
    setProvisionFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setProvisionSubmitting(true);
    try {
      const trimmedName = provisionName.trim();
      const trimmedSlug = provisionSlug.trim();
      const trimmedPlan = provisionPlan.trim();
      await onProvisionSchool({
        name: trimmedName,
        slug: trimmedSlug,
        ...(trimmedPlan ? { planSlug: trimmedPlan } : {}),
      });
      setProvisionName("");
      setProvisionSlug("");
      setProvisionPlan("");
      onProvisionDraftChange?.(null);
      setProvisionOpen(false);
      setLocalSuccess(t("provisionSuccess", { name: trimmedName, slug: trimmedSlug }));
    } catch {
      // Action error mapped cleanly via actionError or caller
    } finally {
      setProvisionSubmitting(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!pendingToggle) return;
    const { school, featureKey, nextEnabled } = pendingToggle;
    const lockId = `${school.id}:${featureKey}`;
    setLocalError(null);
    setLocalSuccess(null);
    setTogglingKey(lockId);
    try {
      const updated = await onToggleFeature(school.id, featureKey, nextEnabled);
      const effectiveEnabled = updated ? updated.isEnabled : nextEnabled;
      await onRefetchSchools();
      setLocalSuccess(
        effectiveEnabled
          ? t("featureEnableSuccess", {
              feature: featureLabel(featureKey),
              school: school.name,
            })
          : t("featureDisableSuccess", {
              feature: featureLabel(featureKey),
              school: school.name,
            }),
      );
      setPendingToggle(null);
    } catch {
      // Pessimistic update: keep server state on error and close confirm dialog
      setPendingToggle(null);
    } finally {
      setTogglingKey(null);
    }
  };

  const handleInviteSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!inviteTarget) return;
    setLocalError(null);

    const trimmedEmail = inviteEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setInviteEmailError(t("inviteEmailRequired"));
      return;
    }
    setInviteEmailError(undefined);
    setInviteSubmitting(true);
    try {
      const res = await onInvitePrincipal(inviteTarget.id, {
        email: trimmedEmail,
        ...(inviteFirstName.trim() ? { firstName: inviteFirstName.trim() } : {}),
        ...(inviteLastName.trim() ? { lastName: inviteLastName.trim() } : {}),
      });
      setInviteEmail("");
      setInviteFirstName("");
      setInviteLastName("");
      setInviteConfirmation(res);
    } catch {
      // Error surfaced via mapped actionError
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleConfirmReseed = async () => {
    if (!reseedTarget) return;
    setLocalError(null);
    setLocalSuccess(null);
    setReseedSubmitting(true);
    try {
      const res = await onReseedRoles(reseedTarget.id);
      setLocalSuccess(
        t("reseedSuccess", {
          count: res.reseededRoles,
          school: reseedTarget.name,
        }),
      );
      setReseedTarget(null);
    } catch {
      setReseedTarget(null);
    } finally {
      setReseedSubmitting(false);
    }
  };

  if (accessDenied || actionError?.kind === "access_denied") {
    return (
      <section
        aria-labelledby="platform-access-denied-title"
        className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert
            className="mt-0.5 size-5 shrink-0 text-[var(--color-danger-text)]"
            aria-hidden="true"
          />
          <div>
            <h1
              id="platform-access-denied-title"
              className="font-display text-xl font-bold text-[var(--color-text)]"
            >
              {t("accessDeniedTitle")}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">{t("accessDeniedBody")}</p>
          </div>
        </div>
      </section>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, limit)));
  const bannerError = localError;
  const bannerSuccess = localSuccess ?? actionSuccess;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-text)]">
            {t("pageTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t("pageSubtitle")}</p>
        </div>

        <Button
          type="button"
          className="h-11 gap-2 self-start sm:self-auto"
          onClick={() => {
            setLocalError(null);
            setProvisionFieldErrors({});
            setProvisionOpen(true);
          }}
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{t("provisionOpenButton")}</span>
        </Button>
      </div>

      {provisionDraft &&
        (provisionDraft.name || provisionDraft.slug || provisionDraft.planSlug) && (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] px-4 py-3 text-sm text-[var(--color-badge-info-text)]"
          >
            {t("draftPreservedNotice")}
          </div>
        )}

      {bannerError && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-md)] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-[var(--color-danger-text)]"
        >
          {bannerError}
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-4 py-3 text-sm text-[var(--color-badge-success-text)]"
        >
          {bannerSuccess}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full max-w-sm space-y-1.5">
          <Label htmlFor="platform-schools-search">{t("searchLabel")}</Label>
          <Input
            id="platform-schools-search"
            type="search"
            placeholder={t("searchPlaceholder")}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
        <p className="text-xs font-medium text-[var(--color-text-muted)]">
          {t("totalLabel", { count: total })}
        </p>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((skeleton) => (
            <div
              key={skeleton}
              className="h-36 animate-pulse rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-raised)]"
            />
          ))}
        </div>
      ) : schools.length === 0 ? (
        <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-8 text-center">
          <Building2 className="mx-auto size-8 text-[var(--color-text-muted)]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[var(--color-text)]">
            {t("emptyTitle")}
          </h2>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t("emptyBody")}</p>
        </section>
      ) : (
        <div className="space-y-4">
          {schools.map((school) => {
            const featuresByKey = new Map(
              school.features.map((item) => [item.featureKey, item.isEnabled]),
            );
            return (
              <article
                key={school.id}
                className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5 shadow-sm"
              >
                <div className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-[var(--color-text)]">
                        {school.name}
                      </h2>
                      <span className="rounded-full border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-badge-success-text)]">
                        {t("activeBadge")}
                      </span>
                      <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-muted)]">
                        {t("planLabel", {
                          plan: school.plan ? school.plan.name : t("planNone"),
                        })}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-[var(--color-text-muted)]">
                      {school.slug} · {t("createdAtLabel", { date: school.createdAt.slice(0, 10) })}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 gap-2"
                      onClick={() => {
                        setLocalError(null);
                        setInviteEmailError(undefined);
                        setInviteConfirmation(null);
                        setInviteTarget(school);
                      }}
                    >
                      <MailPlus className="size-4" aria-hidden="true" />
                      <span>{t("inviteOpenButton")}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 gap-2"
                      onClick={() => {
                        setLocalError(null);
                        setReseedTarget(school);
                      }}
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      <span>{t("reseedOpenButton")}</span>
                    </Button>
                  </div>
                </div>

                <div className="mt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    {t("featuresHeading")}
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {CANONICAL_PLATFORM_FEATURE_KEYS.map((featureKey) => {
                      const isEnabled = featuresByKey.get(featureKey) ?? false;
                      const label = featureLabel(featureKey);
                      const isSavingThis = togglingKey === `${school.id}:${featureKey}`;
                      return (
                        <div
                          key={featureKey}
                          className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium leading-snug text-[var(--color-text)]">
                              {label}
                            </p>
                            <p className="font-mono text-xs text-[var(--color-text-muted)]">
                              {featureKey}
                            </p>
                          </div>
                          <Button
                            type="button"
                            role="switch"
                            aria-checked={isEnabled}
                            aria-label={t("featureToggleAction", {
                              feature: label,
                              school: school.name,
                            })}
                            variant={isEnabled ? "default" : "outline"}
                            className="h-11 min-w-11 shrink-0 px-3 text-xs"
                            disabled={togglingKey !== null}
                            onClick={() => {
                              setLocalError(null);
                              setPendingToggle({
                                school,
                                featureKey,
                                nextEnabled: !isEnabled,
                              });
                            }}
                          >
                            {isSavingThis
                              ? t("featureSaving")
                              : isEnabled
                                ? t("featureEnabled")
                                : t("featureDisabled")}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4">
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            {t("prevPage")}
          </Button>
          <span className="text-sm text-[var(--color-text-muted)]">
            {t("pageLabel", { page, totalPages })}
          </span>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            {t("nextPage")}
          </Button>
        </div>
      )}

      {/* Provision School Dialog */}
      <Dialog open={provisionOpen} onOpenChange={setProvisionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("provisionModalTitle")}</DialogTitle>
            <DialogDescription>{t("provisionModalSubtitle")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleProvisionSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="provision-school-name">{t("provisionNameLabel")}</Label>
              <Input
                id="provision-school-name"
                placeholder={t("provisionNamePlaceholder")}
                value={provisionName}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setProvisionName(nextName);
                  syncProvisionDraft({
                    name: nextName,
                    slug: provisionSlug,
                    planSlug: provisionPlan,
                  });
                }}
                aria-invalid={Boolean(provisionFieldErrors.name)}
                aria-describedby={provisionFieldErrors.name ? "provision-name-error" : undefined}
              />
              {provisionFieldErrors.name && (
                <p
                  id="provision-name-error"
                  className="text-xs font-medium text-[var(--color-danger-text)]"
                >
                  {provisionFieldErrors.name}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="provision-school-slug">{t("provisionSlugLabel")}</Label>
              <Input
                id="provision-school-slug"
                placeholder={t("provisionSlugPlaceholder")}
                value={provisionSlug}
                onChange={(e) => {
                  const nextSlug = e.target.value;
                  setProvisionSlug(nextSlug);
                  syncProvisionDraft({
                    name: provisionName,
                    slug: nextSlug,
                    planSlug: provisionPlan,
                  });
                }}
                aria-invalid={Boolean(provisionFieldErrors.slug)}
                aria-describedby={provisionFieldErrors.slug ? "provision-slug-error" : undefined}
              />
              {provisionFieldErrors.slug && (
                <p
                  id="provision-slug-error"
                  className="text-xs font-medium text-[var(--color-danger-text)]"
                >
                  {provisionFieldErrors.slug}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="provision-school-plan">{t("provisionPlanLabel")}</Label>
              <Input
                id="provision-school-plan"
                placeholder={t("provisionPlanPlaceholder")}
                value={provisionPlan}
                onChange={(e) => {
                  const nextPlan = e.target.value;
                  setProvisionPlan(nextPlan);
                  syncProvisionDraft({
                    name: provisionName,
                    slug: provisionSlug,
                    planSlug: nextPlan,
                  });
                }}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => setProvisionOpen(false)}
              >
                {t("cancelAction")}
              </Button>
              <Button type="submit" className="h-11" disabled={provisionSubmitting}>
                {provisionSubmitting ? t("provisionSubmitting") : t("provisionSubmit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Feature Toggle Confirm Dialog */}
      <Dialog
        open={Boolean(pendingToggle)}
        onOpenChange={(open) => {
          if (!open && togglingKey === null) {
            setPendingToggle(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingToggle
                ? pendingToggle.nextEnabled
                  ? t("featureConfirmEnableTitle", {
                      feature: featureLabel(pendingToggle.featureKey),
                      school: pendingToggle.school.name,
                    })
                  : t("featureConfirmDisableTitle", {
                      feature: featureLabel(pendingToggle.featureKey),
                      school: pendingToggle.school.name,
                    })
                : ""}
            </DialogTitle>
            <DialogDescription>
              {pendingToggle
                ? pendingToggle.nextEnabled
                  ? t("featureConfirmEnableBody", {
                      feature: featureLabel(pendingToggle.featureKey),
                      school: pendingToggle.school.name,
                      slug: pendingToggle.school.slug,
                    })
                  : t("featureConfirmDisableBody", {
                      feature: featureLabel(pendingToggle.featureKey),
                      school: pendingToggle.school.name,
                      slug: pendingToggle.school.slug,
                    })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={togglingKey !== null}
              onClick={() => setPendingToggle(null)}
            >
              {t("cancelAction")}
            </Button>
            <Button
              type="button"
              className="h-11"
              disabled={togglingKey !== null}
              onClick={() => void handleConfirmToggle()}
            >
              {t("confirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite Principal Dialog (Generic confirmation only — never echoes email) */}
      <Dialog
        open={Boolean(inviteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setInviteTarget(null);
            setInviteConfirmation(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {inviteTarget ? t("inviteModalTitle", { school: inviteTarget.name }) : ""}
            </DialogTitle>
            <DialogDescription>{t("inviteModalSubtitle")}</DialogDescription>
          </DialogHeader>

          {inviteConfirmation ? (
            <div className="space-y-4">
              <div
                role="status"
                className="rounded-[var(--radius-md)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] p-4 text-sm text-[var(--color-badge-success-text)]"
              >
                <p className="font-medium">{inviteConfirmation.message}</p>
                <p className="mt-1 text-xs">
                  {t("inviteExpiresLabel", { date: inviteConfirmation.expiresAt })}
                </p>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  className="h-11"
                  onClick={() => {
                    setInviteTarget(null);
                    setInviteConfirmation(null);
                  }}
                >
                  {t("confirmAction")}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleInviteSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="invite-principal-email">{t("inviteEmailLabel")}</Label>
                <Input
                  id="invite-principal-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => {
                    setInviteEmail(e.target.value);
                    if (inviteEmailError) setInviteEmailError(undefined);
                  }}
                  aria-invalid={Boolean(inviteEmailError)}
                  aria-describedby={inviteEmailError ? "invite-principal-email-error" : undefined}
                />
                {inviteEmailError && (
                  <p
                    id="invite-principal-email-error"
                    className="text-xs font-medium text-[var(--color-danger-text)]"
                  >
                    {inviteEmailError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="invite-principal-first">{t("inviteFirstNameLabel")}</Label>
                  <Input
                    id="invite-principal-first"
                    value={inviteFirstName}
                    onChange={(e) => setInviteFirstName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invite-principal-last">{t("inviteLastNameLabel")}</Label>
                  <Input
                    id="invite-principal-last"
                    value={inviteLastName}
                    onChange={(e) => setInviteLastName(e.target.value)}
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={() => setInviteTarget(null)}
                >
                  {t("cancelAction")}
                </Button>
                <Button type="submit" className="h-11" disabled={inviteSubmitting}>
                  {inviteSubmitting ? t("inviteSubmitting") : t("inviteSubmit")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Reseed Roles Confirm Dialog */}
      <Dialog
        open={Boolean(reseedTarget)}
        onOpenChange={(open) => {
          if (!open && !reseedSubmitting) setReseedTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reseedTarget ? t("reseedModalTitle", { school: reseedTarget.name }) : ""}
            </DialogTitle>
            <DialogDescription>
              {reseedTarget
                ? t("reseedModalBody", {
                    school: reseedTarget.name,
                    slug: reseedTarget.slug,
                  })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={reseedSubmitting}
              onClick={() => setReseedTarget(null)}
            >
              {t("cancelAction")}
            </Button>
            <Button
              type="button"
              className="h-11"
              disabled={reseedSubmitting}
              onClick={() => void handleConfirmReseed()}
            >
              {reseedSubmitting ? t("reseedSubmitting") : t("reseedConfirmButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
