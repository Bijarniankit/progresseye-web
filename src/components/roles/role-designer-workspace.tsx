"use client";

import { Lock, Plus, SearchX, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { RoleEditorPanel } from "./role-editor-panel";
import { RoleUsersPanel } from "./role-users-panel";
import {
  type DirectoryUserItem,
  groupPermissionsByModule,
  type PermissionCatalogItem,
  type RoleActionError,
  type RoleDetail,
  type RoleItem,
  type RolesTab,
  type StaffInviteResult,
} from "./roles-types";
import { StaffInvitePanel, type StaffProfileOption } from "./staff-invite-panel";

export interface RoleDesignerWorkspaceProps {
  effectivePermissions: readonly string[];
  actorRoles: readonly string[];
  actorUserId: string | null;
  roles: readonly RoleItem[];
  staffProfiles?: readonly StaffProfileOption[];
  selectedRoleDetail: RoleDetail | null;
  roleNotFound?: boolean;
  permissionsCatalog: readonly PermissionCatalogItem[];
  users: readonly DirectoryUserItem[];
  totalUsers: number;
  loadingUsers?: boolean;
  tab: RolesTab;
  q: string;
  moduleFilter: string;
  selectedRoleParam: string;
  page: number;
  limit: number;
  userSearch: string;
  savingRole?: boolean;
  busyUsers?: boolean;
  submittingInvite?: boolean;
  roleError?: RoleActionError | null;
  roleSuccess?: string | null;
  usersError?: RoleActionError | null;
  usersSuccess?: string | null;
  inviteError?: RoleActionError | null;
  inviteResult?: StaffInviteResult | null;
  initialPreviewOpenModal?: "empty_perms" | "delete_confirm" | "clone_modal" | null;
  initialDraftPermissions?: string[];
  onClearBlockedError?: () => void;
  onTabChange: (tab: RolesTab) => void;
  onQChange: (q: string) => void;
  onModuleFilterChange: (module: string) => void;
  onSelectRole: (roleIdOrNew: string) => void;
  onClearRoleSelection: () => void;
  onPageChange: (page: number) => void;
  onUserSearchChange: (search: string) => void;
  onReloadRole: () => void;
  onSaveRole: (payload: {
    name: string;
    slug?: string;
    description?: string;
    permissionCodes: string[];
    expectedUpdatedAt?: string;
  }) => void | Promise<void>;
  onCloneRole: (payload: {
    sourceRoleId: string;
    name: string;
    slug: string;
    description?: string;
  }) => void | Promise<void>;
  onDeleteRole: (roleId: string) => void | Promise<void>;
  onAssignRole: (payload: { userId: string; roleId: string }) => void | Promise<void>;
  onUnassignRole: (payload: { userId: string; roleId: string }) => void | Promise<void>;
  onDeactivateUser: (userId: string) => void | Promise<void>;
  onSubmitInvite: (payload: {
    email: string;
    roleId: string;
    firstName?: string;
    lastName?: string;
    staffProfileId?: string;
  }) => void | Promise<void>;
}

export function RoleDesignerWorkspace({
  effectivePermissions,
  actorRoles,
  actorUserId,
  roles,
  staffProfiles = [],
  selectedRoleDetail,
  roleNotFound = false,
  permissionsCatalog,
  users,
  totalUsers,
  loadingUsers = false,
  tab,
  q,
  moduleFilter,
  selectedRoleParam,
  page,
  limit,
  userSearch,
  savingRole = false,
  busyUsers = false,
  submittingInvite = false,
  roleError = null,
  roleSuccess = null,
  usersError = null,
  usersSuccess = null,
  inviteError = null,
  inviteResult = null,
  initialPreviewOpenModal = null,
  initialDraftPermissions,
  onClearBlockedError,
  onTabChange,
  onQChange,
  onModuleFilterChange,
  onSelectRole,
  onClearRoleSelection,
  onPageChange,
  onUserSearchChange,
  onReloadRole,
  onSaveRole,
  onCloneRole,
  onDeleteRole,
  onAssignRole,
  onUnassignRole,
  onDeactivateUser,
  onSubmitInvite,
}: RoleDesignerWorkspaceProps) {
  const t = useTranslations("app.roles");

  const permSet = React.useMemo(() => new Set(effectivePermissions), [effectivePermissions]);
  const actorRoleSet = React.useMemo(() => new Set(actorRoles), [actorRoles]);

  const canReadRoles = permSet.has("identity.role.read");
  const canCreate = permSet.has("identity.role.create");
  const canUpdate = permSet.has("identity.role.update");
  const canDelete = permSet.has("identity.role.delete");
  const canAssign = permSet.has("identity.role.assign");
  const canReadUsers = permSet.has("identity.user.read");
  const canDeactivateUsers = permSet.has("identity.user.update");
  const canInvite = permSet.has("tenancy.invite.create");

  const groupedAll = React.useMemo(
    () => groupPermissionsByModule(permissionsCatalog),
    [permissionsCatalog],
  );

  const groupedFiltered = React.useMemo(() => {
    const query = q.trim().toLowerCase();
    return groupedAll
      .filter((g) => !moduleFilter || moduleFilter === "all" || g.module === moduleFilter)
      .map((g) => ({
        module: g.module,
        permissions: query
          ? g.permissions.filter((p) => p.code.toLowerCase().includes(query))
          : g.permissions,
      }))
      .filter((g) => g.permissions.length > 0);
  }, [groupedAll, moduleFilter, q]);

  const filteredRoles = React.useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return roles;
    return roles.filter(
      (r) =>
        r.name.toLowerCase().includes(query) ||
        r.slug.toLowerCase().includes(query) ||
        (selectedRoleDetail?.id === r.id &&
          selectedRoleDetail.permissions.some((p) => p.toLowerCase().includes(query))),
    );
  }, [roles, q, selectedRoleDetail]);

  if (!canReadRoles) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)] flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-status-danger)]" />
        <div className="space-y-1">
          <h1 className="font-display text-lg font-semibold text-[var(--color-text)]">
            {t("accessDeniedTitle")}
          </h1>
          <p className="text-sm text-[var(--color-text-muted)]">{t("accessDeniedBody")}</p>
        </div>
      </div>
    );
  }

  const isCreateMode = selectedRoleParam === "new" && canCreate;
  const matchedListItem = roles.find((r) => r.id === selectedRoleDetail?.id);

  return (
    <div className="space-y-6">
      {/* Header (top bar already provides the single page <h1> title) */}
      <div className="space-y-1">
        <h2 className="hidden sm:block font-display text-xl font-bold tracking-tight text-[var(--color-text)]">
          {t("workspaceHeading")}
        </h2>
        <p className="text-sm text-[var(--color-text-muted)]">{t("subtitle")}</p>
      </div>

      <Tabs value={tab} onValueChange={(v) => onTabChange(v as RolesTab)} className="space-y-4">
        <TabsList className="flex w-full overflow-x-auto flex-nowrap justify-start h-auto gap-1 sm:w-auto sm:inline-flex">
          <TabsTrigger value="roles" className="min-h-11 sm:min-h-9 shrink-0 whitespace-nowrap">
            {t("tabRoles")}
          </TabsTrigger>
          <TabsTrigger value="users" className="min-h-11 sm:min-h-9 shrink-0 whitespace-nowrap">
            {t("tabUsers")}
          </TabsTrigger>
          <TabsTrigger value="invites" className="min-h-11 sm:min-h-9 shrink-0 whitespace-nowrap">
            {t("tabInvites")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="roles" className="space-y-4">
          {/* Search & Module Filters */}
          <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 shadow-[var(--shadow-e1)] grid grid-cols-1 sm:grid-cols-[1fr_220px_auto] gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="roles-search-input">{t("searchRolesLabel")}</Label>
              <Input
                id="roles-search-input"
                type="search"
                value={q}
                onChange={(e) => onQChange(e.target.value)}
                placeholder={t("searchRolesPlaceholder")}
                className="min-h-11 sm:min-h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="roles-module-select">{t("moduleFilterLabel")}</Label>
              <Select
                value={moduleFilter || "all"}
                onValueChange={(v) => onModuleFilterChange(v === "all" ? "" : v)}
              >
                <SelectTrigger id="roles-module-select" className="min-h-11 sm:min-h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allModulesOption")}</SelectItem>
                  {groupedAll.map((g) => (
                    <SelectItem key={g.module} value={g.module}>
                      {g.module}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {canCreate && (
              <Button
                type="button"
                onClick={() => onSelectRole("new")}
                className="min-h-11 sm:min-h-10"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                {t("newRoleButton")}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">
            {/* Role List */}
            <aside className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-3 shadow-[var(--shadow-e1)] space-y-2">
              <div className="px-2 py-1 text-xs font-medium text-[var(--color-text-muted)]">
                {t("roleCountSummary", { count: filteredRoles.length })}
              </div>
              <ul className="space-y-1.5">
                {filteredRoles.map((r) => {
                  const isSelected = !isCreateMode && selectedRoleDetail?.id === r.id;
                  const isOwn = actorRoleSet.has(r.slug);

                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => onSelectRole(r.id)}
                        aria-current={isSelected ? "true" : undefined}
                        className={cn(
                          "w-full text-left rounded-[var(--radius-lg)] border p-3 min-h-11 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]",
                          isSelected
                            ? "border-[var(--color-brand)] bg-[var(--color-surface-raised)]"
                            : "border-[var(--color-border-muted)] bg-[var(--color-surface-card)] hover:bg-[var(--color-surface-raised)]",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--color-text)] truncate">
                            {r.name}
                          </span>
                          {r.isSystem && (
                            <Lock
                              role="img"
                              aria-label={t("systemRoleLockLabel")}
                              className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]"
                            />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
                          <span className="font-mono">{r.slug}</span>
                          <span>·</span>
                          <span>{t("permissionsCountLabel", { count: r.permissionsCount })}</span>
                          <span>·</span>
                          <span>{t("usersCountLabel", { count: r.usersCount })}</span>
                        </div>
                        {(isOwn || r.requires2Fa) && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {isOwn && (
                              <span className="rounded-full border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-badge-warning-text)]">
                                {t("ownRoleBadge")}
                              </span>
                            )}
                            {r.requires2Fa && (
                              <span className="rounded-full border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-badge-info-text)]">
                                {t("twoFactorRequiredBadge")}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            {/* Right Pane: Role Not Found, Create, or Edit */}
            <div className="min-w-0">
              {roleNotFound && !isCreateMode ? (
                <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)] flex flex-col items-start gap-3">
                  <div className="flex items-start gap-3">
                    <SearchX className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-text-muted)]" />
                    <div className="space-y-1">
                      <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
                        {t("roleNotFoundTitle")}
                      </h2>
                      <p className="text-sm text-[var(--color-text-muted)]">
                        {t("roleNotFoundBody")}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onClearRoleSelection}
                    className="min-h-11 sm:min-h-9"
                  >
                    {t("backToRolesButton")}
                  </Button>
                </div>
              ) : isCreateMode || selectedRoleDetail ? (
                <RoleEditorPanel
                  mode={isCreateMode ? "create" : "edit"}
                  role={selectedRoleDetail}
                  usersCount={matchedListItem?.usersCount ?? 0}
                  groupedPermissions={groupedFiltered}
                  actorPermissions={effectivePermissions}
                  isOwnRole={
                    !isCreateMode &&
                    Boolean(selectedRoleDetail && actorRoleSet.has(selectedRoleDetail.slug))
                  }
                  canCreate={canCreate}
                  canUpdate={canUpdate}
                  canDelete={canDelete}
                  saving={savingRole}
                  actionError={roleError}
                  actionSuccess={roleSuccess}
                  initialPreviewOpenModal={initialPreviewOpenModal}
                  initialDraftPermissions={initialDraftPermissions}
                  onClearBlockedError={onClearBlockedError}
                  onReloadRole={onReloadRole}
                  onSaveRole={onSaveRole}
                  onCloneRole={onCloneRole}
                  onDeleteRole={onDeleteRole}
                />
              ) : null}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="users">
          <RoleUsersPanel
            canReadUsers={canReadUsers}
            canAssignRoles={canAssign}
            canDeactivateUsers={canDeactivateUsers}
            currentUserId={actorUserId}
            roles={roles}
            users={users}
            totalUsers={totalUsers}
            page={page}
            limit={limit}
            userSearch={userSearch}
            loadingUsers={loadingUsers}
            busy={busyUsers}
            actionError={usersError}
            actionSuccess={usersSuccess}
            onUserSearchChange={onUserSearchChange}
            onPageChange={onPageChange}
            onAssignRole={onAssignRole}
            onUnassignRole={onUnassignRole}
            onDeactivateUser={onDeactivateUser}
          />
        </TabsContent>

        <TabsContent value="invites">
          <StaffInvitePanel
            canInvite={canInvite}
            roles={roles}
            staffProfiles={staffProfiles}
            submitting={submittingInvite}
            result={inviteResult}
            actionError={inviteError}
            onSubmitInvite={onSubmitInvite}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
