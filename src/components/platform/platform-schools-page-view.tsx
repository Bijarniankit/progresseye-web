"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import * as React from "react";
import { PlatformSchoolsWorkspace } from "@/components/platform/platform-schools-workspace";
import { ApiProblemError } from "@/lib/api/client";
import {
  getPlatformSchoolControllerListSchoolsQueryKey,
  platformSchoolControllerCreateInvite,
  platformSchoolControllerProvisionSchool,
  platformSchoolControllerReseedRoles,
  platformSchoolControllerToggleFeature,
  usePlatformSchoolControllerListSchools,
} from "@/lib/api/generated/endpoints/platform-school-provisioning/platform-school-provisioning";
import type {
  CreatePrincipalInviteDto,
  CreateSchoolDto,
  PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
} from "@/lib/api/generated/model";
import { usePlatformAuth } from "@/lib/platform/platform-auth-context";
import {
  mapPlatformApiError,
  type PlatformMappedError,
} from "@/lib/platform/platform-error-helpers";

const PAGE_LIMIT = 20;

export function PlatformSchoolsPageView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status, provisionDraft, setProvisionDraft } = usePlatformAuth();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [actionError, setActionError] = React.useState<PlatformMappedError | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  React.useEffect(() => {
    if (status !== "authenticated") {
      router.replace("/platform/login");
    }
  }, [status, router]);

  const queryParams = React.useMemo(
    () => ({
      page,
      limit: PAGE_LIMIT,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
    }),
    [page, debouncedSearch],
  );

  const schoolsQuery = usePlatformSchoolControllerListSchools(queryParams, {
    query: {
      enabled: status === "authenticated",
      retry: false,
    },
  });

  if (status !== "authenticated") {
    return null;
  }

  const queryError =
    schoolsQuery.error instanceof ApiProblemError
      ? mapPlatformApiError(schoolsQuery.error, { isPlatformConsole: true })
      : null;
  const effectiveError = actionError ?? queryError;
  const accessDenied = effectiveError?.kind === "access_denied";

  const handleError = (err: unknown): never => {
    if (err instanceof ApiProblemError) {
      setActionError(mapPlatformApiError(err, { isPlatformConsole: true }));
    }
    throw err;
  };

  const refetchSchools = async () => {
    await queryClient.invalidateQueries({
      queryKey: getPlatformSchoolControllerListSchoolsQueryKey(),
    });
    await schoolsQuery.refetch();
  };

  return (
    <PlatformSchoolsWorkspace
      schools={schoolsQuery.data?.items ?? []}
      total={schoolsQuery.data?.total ?? 0}
      page={schoolsQuery.data?.page ?? page}
      limit={schoolsQuery.data?.limit ?? PAGE_LIMIT}
      search={search}
      loading={schoolsQuery.isLoading}
      accessDenied={accessDenied}
      actionError={effectiveError}
      provisionDraft={provisionDraft}
      onProvisionDraftChange={setProvisionDraft}
      onSearchChange={setSearch}
      onPageChange={setPage}
      onProvisionSchool={async (dto: CreateSchoolDto) => {
        setActionError(null);
        try {
          await platformSchoolControllerProvisionSchool(dto);
          await refetchSchools();
        } catch (err) {
          return handleError(err);
        }
      }}
      onToggleFeature={async (
        schoolId: string,
        featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
        isEnabled: boolean,
      ) => {
        setActionError(null);
        try {
          return await platformSchoolControllerToggleFeature(schoolId, featureKey, { isEnabled });
        } catch (err) {
          return handleError(err);
        }
      }}
      onInvitePrincipal={async (schoolId: string, dto: CreatePrincipalInviteDto) => {
        setActionError(null);
        try {
          return await platformSchoolControllerCreateInvite(schoolId, dto);
        } catch (err) {
          return handleError(err);
        }
      }}
      onReseedRoles={async (schoolId: string) => {
        setActionError(null);
        try {
          return await platformSchoolControllerReseedRoles(schoolId);
        } catch (err) {
          return handleError(err);
        }
      }}
      onRefetchSchools={refetchSchools}
    />
  );
}
