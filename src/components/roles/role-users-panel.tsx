"use client";

import { AlertCircle, ShieldOff, UserCheck, UserMinus, UserPlus } from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DirectoryUserItem, RoleActionError, RoleItem } from "./roles-types";

export interface RoleUsersPanelProps {
  canReadUsers: boolean;
  canAssignRoles: boolean;
  canDeactivateUsers: boolean;
  currentUserId: string | null;
  roles: readonly RoleItem[];
  users: readonly DirectoryUserItem[];
  totalUsers: number;
  page: number;
  limit: number;
  userSearch: string;
  loadingUsers: boolean;
  busy: boolean;
  actionError: RoleActionError | null;
  actionSuccess: string | null;
  onUserSearchChange: (search: string) => void;
  onPageChange: (page: number) => void;
  onAssignRole: (payload: { userId: string; roleId: string }) => void | Promise<void>;
  onUnassignRole: (payload: { userId: string; roleId: string }) => void | Promise<void>;
  onDeactivateUser: (userId: string) => void | Promise<void>;
}

export function RoleUsersPanel({
  canReadUsers,
  canAssignRoles,
  canDeactivateUsers,
  currentUserId,
  roles,
  users,
  totalUsers,
  page,
  limit,
  userSearch,
  loadingUsers,
  busy,
  actionError,
  actionSuccess,
  onUserSearchChange,
  onPageChange,
  onAssignRole,
  onUnassignRole,
  onDeactivateUser,
}: RoleUsersPanelProps) {
  const t = useTranslations("app.roles");

  const activeUsers = React.useMemo(() => users.filter((u) => u.isActive), [users]);
  const [selectedUserId, setSelectedUserId] = React.useState("");
  const [selectedRoleId, setSelectedRoleId] = React.useState("");
  const [unassignTarget, setUnassignTarget] = React.useState<{
    user: DirectoryUserItem;
    role: RoleItem;
  } | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<DirectoryUserItem | null>(null);

  React.useEffect(() => {
    if (!selectedRoleId && roles.length > 0) {
      setSelectedRoleId(roles[0]?.id ?? "");
    }
  }, [roles, selectedRoleId]);

  React.useEffect(() => {
    const firstNonSelf = activeUsers.find((u) => u.id !== currentUserId);
    if (!selectedUserId && firstNonSelf) {
      setSelectedUserId(firstNonSelf.id);
    }
  }, [activeUsers, currentUserId, selectedUserId]);

  if (!canReadUsers) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)] flex items-start gap-3">
        <ShieldOff className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-text-muted)]" />
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
            {t("directoryPermissionMissingTitle")}
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            {t("directoryPermissionMissingBody")}
          </p>
        </div>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(totalUsers / Math.max(1, limit)));
  const rolesBySlug = new Map(roles.map((r) => [r.slug, r]));
  const selfSelected = Boolean(currentUserId && selectedUserId === currentUserId);

  return (
    <div className="space-y-5">
      {actionError && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-lg)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-4 text-sm text-[var(--color-danger-text)] flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p className="font-semibold">
            {actionError.kind === "last_admin"
              ? t("lastAdminTitle")
              : actionError.kind === "self_assign"
                ? t("selfAssignHelper")
                : actionError.kind === "escalation"
                  ? t("escalationTitle")
                  : t("genericErrorTitle")}
          </p>
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="rounded-[var(--radius-lg)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-4 py-2.5 text-sm text-[var(--color-badge-success-text)]"
        >
          {actionSuccess}
        </div>
      )}

      {/* Assign Role to Active User */}
      {canAssignRoles && (
        <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-5 shadow-[var(--shadow-e1)] space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
              {t("assignSectionTitle")}
            </h2>
            <p className="text-xs text-[var(--color-text-muted)]">{t("inactiveAssignNote")}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="assign-user-select">{t("assignUserLabel")}</Label>
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger id="assign-user-select" className="min-h-11 sm:min-h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeUsers.map((u) => {
                    const isSelf = Boolean(currentUserId && u.id === currentUserId);
                    return (
                      <SelectItem key={u.id} value={u.id} disabled={isSelf}>
                        {u.firstName} {u.lastName} ({u.email})
                        {isSelf ? ` — ${t("selfAssignHelper")}` : ""}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="assign-role-select">{t("assignRoleLabel")}</Label>
              <Select value={selectedRoleId} onValueChange={setSelectedRoleId}>
                <SelectTrigger id="assign-role-select" className="min-h-11 sm:min-h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} ({r.slug})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Button
                type="button"
                disabled={busy || !selectedUserId || !selectedRoleId || selfSelected}
                onClick={() => {
                  if (!selectedUserId || !selectedRoleId) return;
                  void onAssignRole({ userId: selectedUserId, roleId: selectedRoleId });
                }}
                className="w-full min-h-11 sm:min-h-10"
              >
                <UserPlus className="h-4 w-4 mr-1.5" />
                {t("assignButton")}
              </Button>
            </div>
          </div>
          {currentUserId && activeUsers.some((u) => u.id === currentUserId) && (
            <p className="text-xs text-[var(--color-text-muted)]">{t("selfAssignHelper")}</p>
          )}
        </section>
      )}

      {/* User Directory (component-state search only, never synced to URL) */}
      <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-5 shadow-[var(--shadow-e1)] space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
            {t("directorySectionTitle")}
          </h2>
          <div className="w-full sm:w-72 space-y-1.5">
            <Label htmlFor="directory-local-search">{t("directorySearchLabel")}</Label>
            <Input
              id="directory-local-search"
              type="search"
              value={userSearch}
              onChange={(e) => onUserSearchChange(e.target.value)}
              placeholder={t("directorySearchPlaceholder")}
              className="min-h-11 sm:min-h-10"
            />
          </div>
        </div>

        {loadingUsers ? (
          <p className="text-sm text-[var(--color-text-muted)]">{t("savingRole")}</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">{t("directoryEmpty")}</p>
        ) : (
          <div className="space-y-3">
            {users.map((u) => {
              const isSelf = Boolean(currentUserId && u.id === currentUserId);
              const deactivateDisabled = !u.isActive || isSelf || busy;

              return (
                <div
                  key={u.id}
                  className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[var(--color-text)] truncate">
                        {u.firstName} {u.lastName}
                      </p>
                      {u.isActive ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-badge-success-text)]">
                          <UserCheck className="h-3 w-3" />
                          {t("statusActiveBadge")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] px-2 py-0.5 text-xs font-medium text-[var(--color-danger-text)]">
                          {t("statusInactiveBadge")}
                        </span>
                      )}
                      <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-card)] px-2 py-0.5 text-xs text-[var(--color-text-muted)]">
                        {u.isTwoFactorEnabled
                          ? t("userTwoFactorOnBadge")
                          : t("userTwoFactorOffBadge")}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)] truncate">{u.email}</p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {u.roleSlugs.map((slug) => {
                        const matchedRole = rolesBySlug.get(slug);
                        return (
                          <span
                            key={`${u.id}-${slug}`}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-card)] px-2 py-0.5 text-xs font-mono text-[var(--color-text)]"
                          >
                            {slug}
                            {canAssignRoles && matchedRole && (
                              <button
                                type="button"
                                aria-label={`${t("unassignButton")} ${slug}`}
                                onClick={() => setUnassignTarget({ user: u, role: matchedRole })}
                                className="ml-1 rounded px-1 text-[var(--color-danger-text)] hover:bg-[var(--color-wash-peach)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                    {canDeactivateUsers && isSelf && (
                      <p className="text-xs text-[var(--color-text-muted)]">
                        {t("deactivatedSelfHelper")}
                      </p>
                    )}
                    {canDeactivateUsers && !u.isActive && (
                      <p className="text-xs text-[var(--color-text-muted)]">
                        {t("alreadyInactiveHelper")}
                      </p>
                    )}
                  </div>

                  {canDeactivateUsers && (
                    <div className="shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={deactivateDisabled}
                        onClick={() => setDeactivateTarget(u)}
                        className="min-h-11 sm:min-h-9 border-[var(--color-status-danger)] text-[var(--color-danger-text)] hover:bg-[var(--color-wash-peach)] disabled:opacity-50"
                      >
                        <UserMinus className="h-3.5 w-3.5 mr-1.5" />
                        {t("deactivateButton")}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-3">
          <span className="text-xs text-[var(--color-text-muted)]">
            {t("pageLabel", { page, totalPages })}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="min-h-11 sm:min-h-9"
            >
              {t("prevPage")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="min-h-11 sm:min-h-9"
            >
              {t("nextPage")}
            </Button>
          </div>
        </div>
      </section>

      {/* Unassign Role Confirm Dialog */}
      <Dialog
        open={Boolean(unassignTarget)}
        onOpenChange={(open) => {
          if (!open) setUnassignTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("unassignConfirmTitle")}</DialogTitle>
            <DialogDescription>
              {t("unassignConfirmBody", {
                role: unassignTarget?.role.name ?? "",
                user: unassignTarget
                  ? `${unassignTarget.user.firstName} ${unassignTarget.user.lastName}`
                  : "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setUnassignTarget(null)}
              className="min-h-11 sm:min-h-9"
            >
              {t("cancelButton")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!unassignTarget) return;
                const payload = {
                  userId: unassignTarget.user.id,
                  roleId: unassignTarget.role.id,
                };
                setUnassignTarget(null);
                void onUnassignRole(payload);
              }}
              className="min-h-11 sm:min-h-9"
            >
              {t("unassignButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deactivate User Confirm Dialog */}
      <Dialog
        open={Boolean(deactivateTarget)}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deactivateConfirmTitle")}</DialogTitle>
            <DialogDescription>
              {t("deactivateConfirmBody", {
                user: deactivateTarget
                  ? `${deactivateTarget.firstName} ${deactivateTarget.lastName}`
                  : "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeactivateTarget(null)}
              className="min-h-11 sm:min-h-9"
            >
              {t("cancelButton")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!deactivateTarget) return;
                const id = deactivateTarget.id;
                setDeactivateTarget(null);
                void onDeactivateUser(id);
              }}
              className="min-h-11 sm:min-h-9"
            >
              {t("deactivateButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
