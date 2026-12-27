"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import * as React from "react";
import { useAppWorkspace } from "@/components/app/app-session-gate";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiProblemError } from "@/lib/api/client";
import {
  getRoleControllerGetEffectivePermissionsForMeQueryKey,
  getRoleControllerGetRoleQueryKey,
  getRoleControllerGetRolesQueryKey,
  getRoleControllerGetUsersQueryKey,
  useRoleControllerAssignRole,
  useRoleControllerCloneRole,
  useRoleControllerCreateRole,
  useRoleControllerCreateStaffInvite,
  useRoleControllerDeactivateUser,
  useRoleControllerDeleteRole,
  useRoleControllerGetRole,
  useRoleControllerGetRoles,
  useRoleControllerGetUsers,
  useRoleControllerListPermissions,
  useRoleControllerUnassignRole,
  useRoleControllerUpdateRole,
} from "@/lib/api/generated/endpoints/identity-roles/identity-roles";
import { usePeopleControllerListStaff } from "@/lib/api/generated/endpoints/people-directory/people-directory";
import { useAuth } from "@/lib/auth/auth-context";
import { RoleDesignerWorkspace } from "./role-designer-workspace";
import {
  mapProblemToRoleActionError,
  type RoleActionError,
  type RolesTab,
  type StaffInviteResult,
} from "./roles-types";

const ROLES_QUERY_PARSERS = {
  q: parseAsString.withDefault(""),
  module: parseAsString.withDefault(""),
  role: parseAsString.withDefault(""),
  tab: parseAsStringLiteral(["roles", "users", "invites"] as const).withDefault("roles"),
  page: parseAsInteger.withDefault(1),
};

const USERS_PAGE_LIMIT = 20;

export function RolesPageView() {
  const t = useTranslations("app.roles");
  const tShell = useTranslations("app.shell");
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { effectivePermissions, actorRoles, refetchWorkspace } = useAppWorkspace();

  const [urlState, setUrlState] = useQueryStates(ROLES_QUERY_PARSERS);
  // Directory search stays strictly in component state (never written into URL/history)
  const [userSearch, setUserSearch] = React.useState("");

  const [roleError, setRoleError] = React.useState<RoleActionError | null>(null);
  const [roleSuccess, setRoleSuccess] = React.useState<string | null>(null);
  const [usersError, setUsersError] = React.useState<RoleActionError | null>(null);
  const [usersSuccess, setUsersSuccess] = React.useState<string | null>(null);
  const [inviteError, setInviteError] = React.useState<RoleActionError | null>(null);
  const [inviteResult, setInviteResult] = React.useState<StaffInviteResult | null>(null);

  const permSet = React.useMemo(() => new Set(effectivePermissions), [effectivePermissions]);
  const canReadRoles = permSet.has("identity.role.read");
  const canReadUsers = permSet.has("identity.user.read");
  const canReadStaff = permSet.has("people.staff.read");
  const canInviteStaff = permSet.has("tenancy.invite.create");

  const staffQuery = usePeopleControllerListStaff(
    { limit: 100 },
    {
      query: {
        enabled: canReadStaff && canInviteStaff,
        retry: false,
      },
    },
  );

  const rolesQuery = useRoleControllerGetRoles({
    query: {
      enabled: canReadRoles,
      retry: false,
    },
  });

  const permissionsQuery = useRoleControllerListPermissions({
    query: {
      enabled: canReadRoles,
      retry: false,
    },
  });

  const rolesList = rolesQuery.data ?? [];
  const effectiveSelectedRoleId = React.useMemo(() => {
    if (urlState.role) return urlState.role;
    return rolesList[0]?.id ?? "";
  }, [urlState.role, rolesList]);

  const shouldFetchRoleDetail =
    canReadRoles && Boolean(effectiveSelectedRoleId) && effectiveSelectedRoleId !== "new";

  const roleDetailQuery = useRoleControllerGetRole(effectiveSelectedRoleId, {
    query: {
      enabled: shouldFetchRoleDetail,
      retry: false,
    },
  });

  const roleNotFound =
    shouldFetchRoleDetail &&
    roleDetailQuery.isError &&
    roleDetailQuery.error instanceof ApiProblemError &&
    roleDetailQuery.error.status === 404;

  const trimmedUserSearch = userSearch.trim();
  const usersParams = {
    page: Math.max(1, urlState.page),
    limit: USERS_PAGE_LIMIT,
    ...(trimmedUserSearch ? { search: trimmedUserSearch } : {}),
  };

  const usersQuery = useRoleControllerGetUsers(usersParams, {
    query: {
      enabled: canReadRoles && canReadUsers && urlState.tab === "users",
      retry: false,
    },
  });

  const createRoleMutation = useRoleControllerCreateRole();
  const updateRoleMutation = useRoleControllerUpdateRole();
  const cloneRoleMutation = useRoleControllerCloneRole();
  const deleteRoleMutation = useRoleControllerDeleteRole();
  const assignRoleMutation = useRoleControllerAssignRole();
  const unassignRoleMutation = useRoleControllerUnassignRole();
  const deactivateUserMutation = useRoleControllerDeactivateUser();
  const inviteMutation = useRoleControllerCreateStaffInvite();

  const invalidateRoleQueries = async (roleId?: string) => {
    await queryClient.invalidateQueries({ queryKey: getRoleControllerGetRolesQueryKey() });
    if (roleId) {
      await queryClient.invalidateQueries({ queryKey: getRoleControllerGetRoleQueryKey(roleId) });
    }
    await queryClient.invalidateQueries({
      queryKey: getRoleControllerGetEffectivePermissionsForMeQueryKey(),
    });
  };

  const invalidateUsersQueries = async () => {
    await queryClient.invalidateQueries({
      queryKey: getRoleControllerGetUsersQueryKey(),
    });
    await queryClient.invalidateQueries({ queryKey: getRoleControllerGetRolesQueryKey() });
  };

  const handleSaveRole = async (payload: {
    name: string;
    slug?: string;
    description?: string;
    permissionCodes: string[];
    expectedUpdatedAt?: string;
  }) => {
    setRoleError(null);
    setRoleSuccess(null);
    try {
      if (effectiveSelectedRoleId === "new") {
        const created = await createRoleMutation.mutateAsync({
          data: {
            name: payload.name,
            slug: payload.slug ?? "",
            ...(payload.description ? { description: payload.description } : {}),
            permissionCodes: payload.permissionCodes,
          },
        });
        await invalidateRoleQueries(created.id);
        await setUrlState({ role: created.id });
        setRoleSuccess(t("createSuccess"));
      } else if (effectiveSelectedRoleId) {
        await updateRoleMutation.mutateAsync({
          id: effectiveSelectedRoleId,
          data: {
            name: payload.name,
            ...(payload.description !== undefined ? { description: payload.description } : {}),
            permissionCodes: payload.permissionCodes,
            ...(payload.expectedUpdatedAt ? { expectedUpdatedAt: payload.expectedUpdatedAt } : {}),
          },
        });
        await invalidateRoleQueries(effectiveSelectedRoleId);
        setRoleSuccess(t("saveSuccess"));
      }
    } catch (err) {
      setRoleError(mapProblemToRoleActionError(err));
    }
  };

  const handleCloneRole = async (payload: {
    sourceRoleId: string;
    name: string;
    slug: string;
    description?: string;
  }) => {
    setRoleError(null);
    setRoleSuccess(null);
    try {
      const cloned = await cloneRoleMutation.mutateAsync({
        id: payload.sourceRoleId,
        data: {
          name: payload.name,
          slug: payload.slug,
          ...(payload.description ? { description: payload.description } : {}),
        },
      });
      await invalidateRoleQueries(cloned.id);
      await setUrlState({ role: cloned.id });
      setRoleSuccess(t("cloneSuccess"));
    } catch (err) {
      setRoleError(mapProblemToRoleActionError(err));
    }
  };

  const handleDeleteRole = async (roleId: string) => {
    setRoleError(null);
    setRoleSuccess(null);
    try {
      await deleteRoleMutation.mutateAsync({ id: roleId });
      await invalidateRoleQueries();
      await setUrlState({ role: "" });
      setRoleSuccess(t("deleteSuccess"));
    } catch (err) {
      setRoleError(mapProblemToRoleActionError(err));
    }
  };

  const handleAssignRole = async (payload: { userId: string; roleId: string }) => {
    setUsersError(null);
    setUsersSuccess(null);
    try {
      await assignRoleMutation.mutateAsync({ data: payload });
      await invalidateUsersQueries();
      setUsersSuccess(t("assignSuccess"));
    } catch (err) {
      setUsersError(mapProblemToRoleActionError(err));
    }
  };

  const handleUnassignRole = async (payload: { userId: string; roleId: string }) => {
    setUsersError(null);
    setUsersSuccess(null);
    try {
      await unassignRoleMutation.mutateAsync({ data: payload });
      await invalidateUsersQueries();
      await refetchWorkspace();
      setUsersSuccess(t("unassignSuccess"));
    } catch (err) {
      setUsersError(mapProblemToRoleActionError(err));
    }
  };

  const handleDeactivateUser = async (userId: string) => {
    setUsersError(null);
    setUsersSuccess(null);
    try {
      await deactivateUserMutation.mutateAsync({ id: userId });
      await invalidateUsersQueries();
      setUsersSuccess(t("deactivateSuccess"));
    } catch (err) {
      setUsersError(mapProblemToRoleActionError(err));
    }
  };

  const handleSubmitInvite = async (payload: {
    email: string;
    roleId: string;
    firstName?: string;
    lastName?: string;
    staffProfileId?: string;
  }) => {
    setInviteError(null);
    setInviteResult(null);
    try {
      const res = await inviteMutation.mutateAsync({ data: payload });
      setInviteResult(res);
    } catch (err) {
      setInviteError(mapProblemToRoleActionError(err));
    }
  };

  if (canReadRoles && (rolesQuery.isLoading || permissionsQuery.isLoading)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-12 w-full rounded-[var(--radius-xl)]" />
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5">
          <Skeleton className="h-72 rounded-[var(--radius-xl)]" />
          <Skeleton className="h-96 rounded-[var(--radius-xl)]" />
        </div>
      </div>
    );
  }

  if (canReadRoles && (rolesQuery.isError || permissionsQuery.isError)) {
    return (
      <div
        role="alert"
        className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)] flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-status-danger)]" />
          <p className="text-sm text-[var(--color-text)]">{t("genericErrorTitle")}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void rolesQuery.refetch();
            void permissionsQuery.refetch();
          }}
        >
          {tShell("retry")}
        </Button>
      </div>
    );
  }

  return (
    <RoleDesignerWorkspace
      effectivePermissions={effectivePermissions}
      actorRoles={actorRoles}
      actorUserId={user?.id ?? null}
      roles={rolesList}
      staffProfiles={staffQuery.data?.items ?? []}
      selectedRoleDetail={roleDetailQuery.data ?? null}
      roleNotFound={roleNotFound}
      permissionsCatalog={permissionsQuery.data ?? []}
      users={usersQuery.data?.items ?? []}
      totalUsers={usersQuery.data?.total ?? 0}
      loadingUsers={usersQuery.isLoading}
      tab={urlState.tab as RolesTab}
      q={urlState.q}
      moduleFilter={urlState.module}
      selectedRoleParam={effectiveSelectedRoleId}
      page={Math.max(1, urlState.page)}
      limit={USERS_PAGE_LIMIT}
      userSearch={userSearch}
      savingRole={
        createRoleMutation.isPending ||
        updateRoleMutation.isPending ||
        cloneRoleMutation.isPending ||
        deleteRoleMutation.isPending
      }
      busyUsers={
        assignRoleMutation.isPending ||
        unassignRoleMutation.isPending ||
        deactivateUserMutation.isPending
      }
      submittingInvite={inviteMutation.isPending}
      roleError={roleError}
      roleSuccess={roleSuccess}
      usersError={usersError}
      usersSuccess={usersSuccess}
      inviteError={inviteError}
      inviteResult={inviteResult}
      onClearBlockedError={() => setRoleError(null)}
      onTabChange={(nextTab) => {
        void setUrlState({ tab: nextTab });
      }}
      onQChange={(nextQ) => {
        void setUrlState({ q: nextQ });
      }}
      onModuleFilterChange={(nextModule) => {
        void setUrlState({ module: nextModule });
      }}
      onSelectRole={(roleIdOrNew) => {
        setRoleError(null);
        setRoleSuccess(null);
        void setUrlState({ role: roleIdOrNew });
      }}
      onClearRoleSelection={() => {
        setRoleError(null);
        void setUrlState({ role: "" });
      }}
      onPageChange={(nextPage) => {
        void setUrlState({ page: Math.max(1, nextPage) });
      }}
      onUserSearchChange={(nextSearch) => {
        setUserSearch(nextSearch);
        if (urlState.page !== 1) {
          void setUrlState({ page: 1 });
        }
      }}
      onReloadRole={() => {
        setRoleError(null);
        void rolesQuery.refetch();
        if (shouldFetchRoleDetail) {
          void roleDetailQuery.refetch();
        }
      }}
      onSaveRole={handleSaveRole}
      onCloneRole={handleCloneRole}
      onDeleteRole={handleDeleteRole}
      onAssignRole={handleAssignRole}
      onUnassignRole={handleUnassignRole}
      onDeactivateUser={handleDeactivateUser}
      onSubmitInvite={handleSubmitInvite}
    />
  );
}
