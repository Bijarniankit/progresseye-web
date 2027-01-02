"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ShieldAlert } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { AppShell } from "@/components/app/app-shell";
import { UnsavedChangesProvider } from "@/components/app/unsaved-changes-context";
import { TwoFactorSetupForm } from "@/components/auth/two-factor-setup-form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AcademicYearProvider, useAcademicYear } from "@/lib/academic/academic-year-context";
import { ApiProblemError } from "@/lib/api/client";
import {
  getRoleControllerGetEffectivePermissionsForMeQueryKey,
  getRoleControllerGetEnabledSchoolFeaturesQueryKey,
  roleControllerGetEffectivePermissionsForMe,
  roleControllerGetEnabledSchoolFeatures,
} from "@/lib/api/generated/endpoints/identity-roles/identity-roles";
import type { EffectivePermissionsResponseDto } from "@/lib/api/generated/model";
import { useAuth } from "@/lib/auth/auth-context";
import { TENANT_SLUG_COOKIE } from "@/lib/auth/tenant-slug";
import { APP_NAV_ITEMS, filterNavItems } from "@/lib/navigation/nav-registry";

export interface AppWorkspaceContextValue {
  effectivePermissions: string[];
  actorRoles: string[];
  enabledFeatures: string[];
  schoolSlug: string | null;
  isTwoFactorRequired: boolean;
  refetchWorkspace: () => Promise<void>;
}

const AppWorkspaceContext = React.createContext<AppWorkspaceContextValue | null>(null);

export function useAppWorkspace(): AppWorkspaceContextValue {
  const ctx = React.useContext(AppWorkspaceContext);
  if (!ctx) {
    throw new Error("useAppWorkspace must be used within AppSessionGate.");
  }
  return ctx;
}

function readSchoolSlugFromBrowser(): string | null {
  if (typeof window === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${TENANT_SLUG_COOKIE}=`));
  if (match) {
    try {
      const val = decodeURIComponent(match.slice(TENANT_SLUG_COOKIE.length + 1)).trim();
      if (val) return val;
    } catch {
      // ignore malformed cookie
    }
  }
  const baseDomain = process.env.NEXT_PUBLIC_TENANT_BASE_DOMAIN?.trim().toLowerCase();
  const host = window.location.hostname.toLowerCase();
  if (baseDomain && host.endsWith(`.${baseDomain}`)) {
    const sub = host.slice(0, -(baseDomain.length + 1));
    if (sub && !sub.includes(".") && sub !== "www" && sub !== "app") {
      return sub;
    }
  }
  return null;
}

export function AppShellSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="min-h-dvh bg-[var(--color-surface)] flex">
      <div className="hidden lg:flex w-16 xl:w-64 flex-col border-r border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 gap-4">
        <Skeleton className="h-8 w-8 xl:w-40" />
        <div className="space-y-2 pt-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
      <div className="flex-1 flex flex-col">
        <div className="h-14 border-b border-[var(--color-border)] bg-[var(--color-surface-card)] px-4 sm:px-6 flex items-center justify-between">
          <Skeleton className="h-5 w-32" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-9 rounded-full" />
            <Skeleton className="h-9 w-24" />
          </div>
        </div>
        <div className="p-6 max-w-6xl w-full mx-auto space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-44 w-full rounded-[var(--radius-xl)]" />
        </div>
      </div>
    </div>
  );
}

export function AppSessionGate({ children }: { children: React.ReactNode }) {
  const t = useTranslations("app.shell");
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const {
    status,
    user,
    sessionSchoolSlug,
    refreshError,
    refreshSession,
    refreshUser,
    logout,
    logoutAll,
  } = useAuth();

  const [schoolSlug, setSchoolSlug] = React.useState<string | null>(null);
  React.useEffect(() => {
    const browserSlug = readSchoolSlugFromBrowser();
    if (sessionSchoolSlug && browserSlug && sessionSchoolSlug !== browserSlug) {
      setSchoolSlug(null);
      return;
    }
    setSchoolSlug(sessionSchoolSlug ?? browserSlug);
  }, [sessionSchoolSlug]);

  const permissionsQuery = useQuery<EffectivePermissionsResponseDto, unknown>({
    queryKey: getRoleControllerGetEffectivePermissionsForMeQueryKey(),
    queryFn: ({ signal }) => roleControllerGetEffectivePermissionsForMe(undefined, signal),
    enabled: status === "authenticated",
    retry: false,
  });

  const isTwoFactorRequired =
    permissionsQuery.error instanceof ApiProblemError &&
    permissionsQuery.error.status === 403 &&
    permissionsQuery.error.problem.code === "TWO_FACTOR_REQUIRED";

  const featuresQuery = useQuery({
    queryKey: getRoleControllerGetEnabledSchoolFeaturesQueryKey(),
    queryFn: ({ signal }) => roleControllerGetEnabledSchoolFeatures(undefined, signal),
    enabled: status === "authenticated" && !isTwoFactorRequired,
    retry: false,
  });

  React.useEffect(() => {
    if (status === "unauthenticated" && !refreshError) {
      router.replace("/login");
    }
  }, [status, refreshError, router]);

  if (status === "loading") {
    return <AppShellSkeleton label={t("loadingWorkspace")} />;
  }

  if (status !== "authenticated" && refreshError) {
    return (
      <div className="min-h-dvh bg-[var(--color-surface)] flex items-center justify-center p-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e2)] space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-status-danger)]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {t("sessionRefreshError")}
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">{refreshError}</p>
            </div>
          </div>
          <div className="flex gap-3">
            <Button type="button" onClick={() => void refreshSession()}>
              {t("retrySession")}
            </Button>
            <Button type="button" variant="outline" onClick={() => router.replace("/login")}>
              {t("signOut")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (status !== "authenticated") {
    return null;
  }

  const pageTitle = pathname?.startsWith("/academic/years")
    ? t("navAcademicYears")
    : pathname?.startsWith("/academic/classes")
      ? t("navAcademicClasses")
      : pathname?.startsWith("/academic/subjects")
        ? t("navAcademicSubjects")
        : pathname?.startsWith("/timetable")
          ? t("navTimetable")
          : pathname?.startsWith("/attendance")
            ? t("navAttendance")
            : pathname?.startsWith("/assessment")
              ? t("navAssessment")
              : pathname?.startsWith("/people/staff")
                ? t("navPeopleStaff")
                : pathname?.startsWith("/people/students")
                  ? t("navPeopleStudents")
                  : pathname?.startsWith("/people/parent-requests")
                    ? t("navPeopleParentRequests")
                    : pathname?.startsWith("/people/import")
                      ? t("navPeopleImport")
                      : pathname?.startsWith("/people/link-child")
                        ? t("navPeopleLinkChild")
                        : pathname?.startsWith("/roles")
                          ? t("navRoles")
                          : pathname?.startsWith("/settings/security")
                            ? t("navSecurity")
                            : t("navDashboard");

  const mobilePageTitle = pathname?.startsWith("/academic/years")
    ? t("navAcademicYearsShort")
    : pathname?.startsWith("/academic/classes")
      ? t("navAcademicClassesShort")
      : pathname?.startsWith("/people/parent-requests")
        ? t("navPeopleParentRequestsShort")
        : pathname?.startsWith("/people/import")
          ? t("navPeopleImportShort")
          : pathname?.startsWith("/people/link-child")
            ? t("navPeopleLinkChildShort")
            : pathname?.startsWith("/assessment")
              ? t("navAssessmentShort")
              : pageTitle;

  const resolvedUser = {
    email: user?.email ?? "",
    firstName: user?.firstName,
    lastName: user?.lastName,
    roles: permissionsQuery.data?.roles ?? user?.roles ?? [],
  };

  const refetchWorkspace = async () => {
    await refreshUser();
    await queryClient.invalidateQueries({
      queryKey: getRoleControllerGetEffectivePermissionsForMeQueryKey(),
    });
    await queryClient.invalidateQueries({
      queryKey: getRoleControllerGetEnabledSchoolFeaturesQueryKey(),
    });
  };

  if (isTwoFactorRequired) {
    return (
      <AppShell
        navItems={[]}
        pageTitle={pageTitle}
        schoolSlug={schoolSlug}
        user={resolvedUser}
        onLogout={logout}
        onLogoutAll={logoutAll}
      >
        <div className="mx-auto max-w-md space-y-4">
          <div
            role="status"
            className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 flex items-start gap-3"
          >
            <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-status-warning)]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {t("twoFactorGateTitle")}
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">{t("twoFactorGateBody")}</p>
            </div>
          </div>
          <TwoFactorSetupForm
            mode="authenticated"
            onAuthenticatedComplete={() => {
              void refetchWorkspace();
            }}
          />
        </div>
      </AppShell>
    );
  }

  const effectivePermissions = permissionsQuery.data?.permissions ?? null;
  const enabledFeatures = featuresQuery.data?.enabledFeatures ?? null;
  const hasNonTwoFactorError =
    (permissionsQuery.isError && !isTwoFactorRequired) || featuresQuery.isError;

  const actorRoles = permissionsQuery.data?.roles ?? user?.roles ?? [];
  const navItems = filterNavItems(APP_NAV_ITEMS, effectivePermissions, enabledFeatures, actorRoles);

  const workspaceValue: AppWorkspaceContextValue = {
    effectivePermissions: effectivePermissions ?? [],
    actorRoles: permissionsQuery.data?.roles ?? [],
    enabledFeatures: enabledFeatures ?? [],
    schoolSlug,
    isTwoFactorRequired: false,
    refetchWorkspace,
  };

  return (
    <AppWorkspaceContext.Provider value={workspaceValue}>
      <AcademicYearProvider
        effectivePermissions={workspaceValue.effectivePermissions}
        isTwoFactorRequired={false}
      >
        <UnsavedChangesProvider>
          <AppShellWithYearSwitcher
            navItems={navItems}
            pageTitle={pageTitle}
            mobilePageTitle={mobilePageTitle}
            schoolSlug={schoolSlug}
            user={resolvedUser}
            permissionsError={hasNonTwoFactorError ? t("permissionsLoadError") : null}
            onRetryPermissions={
              hasNonTwoFactorError
                ? () => {
                    void permissionsQuery.refetch();
                    void featuresQuery.refetch();
                  }
                : undefined
            }
            onLogout={logout}
            onLogoutAll={logoutAll}
          >
            {children}
          </AppShellWithYearSwitcher>
        </UnsavedChangesProvider>
      </AcademicYearProvider>
    </AppWorkspaceContext.Provider>
  );
}

function AppShellWithYearSwitcher(props: React.ComponentProps<typeof AppShell>) {
  const { canViewYears, years, selectedYearId, setSelectedYearId } = useAcademicYear();
  return (
    <AppShell
      {...props}
      yearSwitcher={
        canViewYears
          ? {
              years,
              selectedYearId,
              onSelectYear: setSelectedYearId,
            }
          : null
      }
    />
  );
}
