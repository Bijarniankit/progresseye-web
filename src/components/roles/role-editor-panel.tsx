"use client";

import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Copy,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  computePermissionDiff,
  type PermissionCatalogItem,
  type RoleActionError,
  type RoleDetail,
  readDescriptionText,
} from "./roles-types";

export interface RoleEditorPanelProps {
  mode: "create" | "edit";
  role: RoleDetail | null;
  usersCount: number;
  groupedPermissions: Array<{ module: string; permissions: PermissionCatalogItem[] }>;
  actorPermissions: readonly string[];
  isOwnRole: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  saving: boolean;
  actionError: RoleActionError | null;
  actionSuccess: string | null;
  initialPreviewOpenModal?: "empty_perms" | "delete_confirm" | "clone_modal" | null;
  initialDraftPermissions?: string[];
  onClearBlockedError?: () => void;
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
}

const SLUG_REGEX = /^[a-z0-9_-]{2,50}$/;

export function RoleEditorPanel({
  mode,
  role,
  usersCount,
  groupedPermissions,
  actorPermissions,
  isOwnRole,
  canCreate,
  canUpdate,
  canDelete,
  saving,
  actionError,
  actionSuccess,
  initialPreviewOpenModal = null,
  initialDraftPermissions,
  onClearBlockedError,
  onReloadRole,
  onSaveRole,
  onCloneRole,
  onDeleteRole,
}: RoleEditorPanelProps) {
  const t = useTranslations("app.roles");

  const initialName = mode === "create" ? "" : (role?.name ?? "");
  const initialSlug = mode === "create" ? "" : (role?.slug ?? "");
  const initialDesc = mode === "create" ? "" : readDescriptionText(role?.description);
  const savedPermissions = React.useMemo(
    () => (mode === "create" ? [] : (role?.permissions ?? [])),
    [mode, role],
  );

  const [name, setName] = React.useState(initialName);
  const [slug, setSlug] = React.useState(initialSlug);
  const [description, setDescription] = React.useState(initialDesc);
  const [selectedPermissions, setSelectedPermissions] = React.useState<string[]>(
    initialDraftPermissions ?? savedPermissions,
  );
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [slugError, setSlugError] = React.useState<string | null>(null);

  const [emptyPermsConfirmOpen, setEmptyPermsConfirmOpen] = React.useState(
    initialPreviewOpenModal === "empty_perms",
  );
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(
    initialPreviewOpenModal === "delete_confirm",
  );
  const [cloneModalOpen, setCloneModalOpen] = React.useState(
    initialPreviewOpenModal === "clone_modal",
  );
  const [cloneName, setCloneName] = React.useState(role ? `${role.name} Copy` : "");
  const [cloneSlug, setCloneSlug] = React.useState(role ? `${role.slug}-copy` : "");
  const [cloneDescription, setCloneDescription] = React.useState("");
  const [cloneValidationError, setCloneValidationError] = React.useState<string | null>(null);

  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const slugInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setName(initialName);
    setSlug(initialSlug);
    setDescription(initialDesc);
    setSelectedPermissions(initialDraftPermissions ?? savedPermissions);
    setNameError(null);
    setSlugError(null);
    if (role) {
      setCloneName(`${role.name} Copy`);
      setCloneSlug(`${role.slug}-copy`);
      setCloneDescription(readDescriptionText(role.description));
    }
  }, [role, initialName, initialSlug, initialDesc, savedPermissions, initialDraftPermissions]);

  const isSystemLocked = mode === "edit" && Boolean(role?.isSystem);
  const isStateLocked = isSystemLocked || (mode === "edit" && isOwnRole);
  const isEditable =
    !isStateLocked && ((mode === "create" && canCreate) || (mode === "edit" && canUpdate));

  const diff = React.useMemo(
    () => computePermissionDiff(savedPermissions, selectedPermissions),
    [savedPermissions, selectedPermissions],
  );
  const isDirtyPermissions = diff.added.length > 0 || diff.removed.length > 0;
  const isDirtyFields =
    name.trim() !== initialName.trim() || description.trim() !== initialDesc.trim();
  const hasPendingChanges =
    mode === "create"
      ? Boolean(name.trim() || slug.trim() || selectedPermissions.length > 0)
      : isDirtyPermissions || isDirtyFields;

  const actorPermSet = React.useMemo(() => new Set(actorPermissions), [actorPermissions]);
  const blockedSet = React.useMemo(
    () => new Set(actionError?.blockedPermissions ?? []),
    [actionError],
  );

  const selectedSet = React.useMemo(() => new Set(selectedPermissions), [selectedPermissions]);
  const hasCheckedBlocked = React.useMemo(
    () => selectedPermissions.some((code) => blockedSet.has(code)),
    [selectedPermissions, blockedSet],
  );

  const togglePermission = (code: string, checked: boolean) => {
    if (!isEditable) return;
    setSelectedPermissions((prev) => {
      if (checked) {
        if (!actorPermSet.has(code)) return prev;
        return prev.includes(code) ? prev : [...prev, code];
      }
      return prev.filter((c) => c !== code);
    });
  };

  const toggleModuleAll = (moduleCodes: string[], selectAll: boolean) => {
    if (!isEditable) return;
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      for (const code of moduleCodes) {
        if (selectAll) {
          if (actorPermSet.has(code)) next.add(code);
        } else {
          next.delete(code);
        }
      }
      return Array.from(next);
    });
  };

  const handleRemoveBlockedPermissions = () => {
    if (blockedSet.size === 0) return;
    setSelectedPermissions((prev) => prev.filter((code) => !blockedSet.has(code)));
    onClearBlockedError?.();
  };

  const commitSave = async () => {
    await onSaveRole({
      name: name.trim(),
      ...(mode === "create" ? { slug: slug.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      permissionCodes: selectedPermissions,
      ...(mode === "edit" && role ? { expectedUpdatedAt: role.updatedAt } : {}),
    });
  };

  const handleSaveClick = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    setSlugError(null);

    if (name.trim().length < 2) {
      setNameError(t("roleNameRequired"));
      nameInputRef.current?.focus();
      return;
    }

    if (mode === "create" && !SLUG_REGEX.test(slug.trim())) {
      setSlugError(t("roleSlugInvalid"));
      slugInputRef.current?.focus();
      return;
    }

    if (selectedPermissions.length === 0) {
      setEmptyPermsConfirmOpen(true);
      return;
    }

    await commitSave();
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role) return;
    setCloneValidationError(null);
    if (cloneName.trim().length < 2) {
      setCloneValidationError(t("roleNameRequired"));
      return;
    }
    if (!SLUG_REGEX.test(cloneSlug.trim())) {
      setCloneValidationError(t("roleSlugInvalid"));
      return;
    }
    await onCloneRole({
      sourceRoleId: role.id,
      name: cloneName.trim(),
      slug: cloneSlug.trim(),
      ...(cloneDescription.trim() ? { description: cloneDescription.trim() } : {}),
    });
    setCloneModalOpen(false);
  };

  const errorBannerTitle =
    actionError?.kind === "escalation"
      ? t("escalationTitle")
      : actionError?.kind === "last_admin"
        ? t("lastAdminTitle")
        : actionError?.kind === "system_immutable"
          ? t("immutableTitle")
          : actionError?.kind === "platform_forbidden"
            ? t("platformForbiddenTitle")
            : t("genericErrorTitle");

  return (
    <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-6 shadow-[var(--shadow-e1)] space-y-5">
      {/* Header row: identity + status badges */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-[var(--color-border)] pb-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-[var(--color-text)] truncate">
              {mode === "create" ? t("createRoleTitle") : role?.name}
            </h2>
            {mode === "edit" && role && (
              <>
                <span className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-muted)] font-mono">
                  {role.slug}
                </span>
                {role.isSystem ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-badge-info-text)]">
                    <Lock className="h-3 w-3" />
                    {t("systemRoleBadge")}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-muted)]">
                    {t("customRoleBadge")}
                  </span>
                )}
                {isOwnRole && (
                  <span className="inline-flex items-center rounded-full border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-badge-warning-text)]">
                    {t("ownRoleBadge")}
                  </span>
                )}
                {role.requires2Fa ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-badge-warning-text)]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t("twoFactorRequiredBadge")}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-muted)]">
                    {t("twoFactorOptionalBadge")}
                  </span>
                )}
              </>
            )}
          </div>
          {(isDirtyPermissions || mode === "create") && (
            <p className="text-xs text-[var(--color-text-muted)]">{t("twoFactorDirtyNote")}</p>
          )}
        </div>

        {/* Clone & Delete actions in header (permission-gated hide; state-blocked disable + helper) */}
        {mode === "edit" && role && (
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            {canCreate && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 sm:min-h-9"
                onClick={() => setCloneModalOpen(true)}
              >
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                {t("cloneButton")}
              </Button>
            )}
            {canDelete && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isStateLocked || saving}
                onClick={() => setDeleteConfirmOpen(true)}
                className="min-h-11 sm:min-h-9 border-[var(--color-status-danger)] text-[var(--color-danger-text)] hover:bg-[var(--color-wash-peach)] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                {t("deleteButton")}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Visible state-blocked helper notices (touch-accessible; never tooltip-only) */}
      {isSystemLocked && (
        <div
          role="status"
          className="rounded-[var(--radius-lg)] border border-[var(--color-badge-info-border)] bg-[var(--color-badge-info-bg)] p-3 text-xs text-[var(--color-badge-info-text)] flex items-start gap-2.5"
        >
          <Lock className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{t("systemRoleHelper")}</p>
        </div>
      )}
      {!isSystemLocked && mode === "edit" && isOwnRole && (
        <div
          role="status"
          className="rounded-[var(--radius-lg)] border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] p-3 text-xs text-[var(--color-badge-warning-text)] flex items-start gap-2.5"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{t("ownRoleHelper")}</p>
        </div>
      )}

      {/* 409 CONFLICT Stale-edit banner */}
      {actionError?.kind === "conflict" && (
        <div
          role="alert"
          className="rounded-[var(--radius-lg)] border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] p-4 text-sm text-[var(--color-badge-warning-text)] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">{t("staleConflictTitle")}</p>
              <p className="text-xs opacity-90">{t("staleConflictBody")}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReloadRole}
            className="min-h-11 sm:min-h-9 bg-[var(--color-surface-card)] text-[var(--color-text)]"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            {t("reloadLatestButton")}
          </Button>
        </div>
      )}

      {/* Escalation / Last-admin / Other error alert */}
      {actionError && actionError.kind !== "conflict" && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-lg)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-4 text-sm text-[var(--color-danger-text)] space-y-2"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">{errorBannerTitle}</p>
              {actionError.blockedPermissions && actionError.blockedPermissions.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs">{t("blockedPermissionsHeading")}</p>
                  <ul
                    className="flex flex-wrap gap-1.5"
                    aria-label={t("blockedPermissionsHeading")}
                  >
                    {actionError.blockedPermissions.map((code) => (
                      <li
                        key={code}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-status-danger)] bg-[var(--color-surface-card)] px-2 py-0.5 text-xs font-mono text-[var(--color-danger-text)]"
                      >
                        <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{code}</span>
                      </li>
                    ))}
                  </ul>
                  {hasCheckedBlocked && isEditable && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRemoveBlockedPermissions}
                      className="min-h-11 sm:min-h-8 bg-[var(--color-surface-card)] text-[var(--color-text)]"
                    >
                      {t("removeBlockedButton")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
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

      {/* Role form + matrix */}
      <form onSubmit={handleSaveClick} className="space-y-5" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="role-name-input">{t("roleNameLabel")}</Label>
            <Input
              id="role-name-input"
              ref={nameInputRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!isEditable || saving}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "role-name-error" : undefined}
            />
            {nameError && (
              <p id="role-name-error" className="text-xs text-[var(--color-danger-text)]">
                {nameError}
              </p>
            )}
          </div>

          {mode === "create" && (
            <div className="space-y-1.5">
              <Label htmlFor="role-slug-input">{t("roleSlugLabel")}</Label>
              <Input
                id="role-slug-input"
                ref={slugInputRef}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                disabled={saving}
                aria-invalid={Boolean(slugError)}
                aria-describedby={slugError ? "role-slug-error" : undefined}
                placeholder="fee-assistant"
              />
              {slugError && (
                <p id="role-slug-error" className="text-xs text-[var(--color-danger-text)]">
                  {slugError}
                </p>
              )}
            </div>
          )}

          <div className={cn("space-y-1.5", mode === "edit" ? "sm:col-span-1" : "sm:col-span-2")}>
            <Label htmlFor="role-desc-input">{t("roleDescriptionLabel")}</Label>
            <Textarea
              id="role-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!isEditable || saving}
            />
          </div>
        </div>

        {/* Live Diff Preview Banner */}
        <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
              {t("diffPreviewTitle")}
            </h3>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-2 py-0.5 font-medium text-[var(--color-badge-success-text)]">
                {t("diffAddedCount", { count: diff.added.length })}
              </span>
              <span className="rounded-full border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] px-2 py-0.5 font-medium text-[var(--color-danger-text)]">
                {t("diffRemovedCount", { count: diff.removed.length })}
              </span>
            </div>
          </div>
          <p className="sr-only" aria-live="polite">
            {t("diffLiveStatus", { added: diff.added.length, removed: diff.removed.length })}
          </p>
          {diff.added.length === 0 && diff.removed.length === 0 ? (
            <p className="text-xs text-[var(--color-text-muted)]">{t("diffNone")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {diff.added.map((code) => (
                <span
                  key={`add-${code}`}
                  className="rounded-[var(--radius-sm)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] px-2 py-0.5 text-xs font-mono text-[var(--color-badge-success-text)]"
                >
                  +{code}
                </span>
              ))}
              {diff.removed.map((code) => (
                <span
                  key={`rem-${code}`}
                  className="rounded-[var(--radius-sm)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] px-2 py-0.5 text-xs font-mono text-[var(--color-danger-text)]"
                >
                  -{code}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Dynamic Module-Grouped Permission Matrix */}
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-[var(--color-text)]">{t("matrixHeading")}</h3>
          {groupedPermissions.map((group) => {
            const moduleCodes = group.permissions.map((p) => p.code);
            const selectableModuleCodes = moduleCodes.filter((c) => actorPermSet.has(c));
            const allChecked =
              selectableModuleCodes.length > 0 &&
              selectableModuleCodes.every((c) => selectedSet.has(c));

            return (
              <fieldset
                key={group.module}
                className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-muted)] pb-2">
                  <legend className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
                    {group.module}
                  </legend>
                  {(canUpdate || (mode === "create" && canCreate)) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!isEditable || saving}
                      onClick={() => toggleModuleAll(moduleCodes, !allChecked)}
                      className="min-h-11 sm:min-h-8 text-xs"
                    >
                      {allChecked ? t("clearModule") : t("selectAllModule")}
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {group.permissions.map((perm) => {
                    const checked = selectedSet.has(perm.code);
                    const isHeld = actorPermSet.has(perm.code);
                    const isBlocked = blockedSet.has(perm.code);
                    const checkboxDisabled = !isEditable || saving || (!isHeld && !checked);
                    const permId = `perm-${perm.code.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
                    const descText = readDescriptionText(perm.description);

                    return (
                      <div
                        key={perm.code}
                        className={cn(
                          "flex items-start gap-3 rounded-[var(--radius-md)] border p-2.5 min-h-11 transition-colors",
                          isBlocked
                            ? "border-[var(--color-status-danger)] bg-[var(--color-wash-peach)]"
                            : "border-[var(--color-border-muted)] bg-[var(--color-surface-raised)]",
                        )}
                      >
                        <Checkbox
                          id={permId}
                          checked={checked}
                          disabled={checkboxDisabled}
                          onCheckedChange={(state) => togglePermission(perm.code, Boolean(state))}
                          className="mt-0.5"
                        />
                        <label
                          htmlFor={permId}
                          className="min-w-0 flex-1 cursor-pointer space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-mono font-medium text-[var(--color-text)] break-all">
                              {perm.code}
                            </span>
                            {(isBlocked || !isHeld) && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-status-danger)] bg-[var(--color-surface-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-danger-text)]">
                                <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{t("blockedBadge")}</span>
                              </span>
                            )}
                          </div>
                          {descText && (
                            <p className="text-xs text-[var(--color-text-muted)]">{descText}</p>
                          )}
                          {!isHeld && (
                            <p className="text-xs font-medium text-[var(--color-danger-text)]">
                              {t("notHeldHelper")}
                            </p>
                          )}
                        </label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>

        {(mode === "create" ? canCreate : canUpdate) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4">
            {hasCheckedBlocked ? (
              <p className="text-xs font-medium text-[var(--color-danger-text)]">
                {t("blockedPendingSaveHelper")}
              </p>
            ) : (
              <span />
            )}
            <Button
              type="submit"
              disabled={!isEditable || saving || !hasPendingChanges || hasCheckedBlocked}
              className="min-h-11 sm:min-h-10"
            >
              {saving
                ? t("savingRole")
                : mode === "create"
                  ? t("createRoleSubmit")
                  : t("saveChangesButton")}
            </Button>
          </div>
        )}
      </form>

      {/* Zero-Permissions Save Confirm Dialog */}
      <Dialog open={emptyPermsConfirmOpen} onOpenChange={setEmptyPermsConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emptyPermsConfirmTitle")}</DialogTitle>
            <DialogDescription>
              {t("emptyPermsConfirmBody", { name: name.trim() || role?.name || "role" })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEmptyPermsConfirmOpen(false)}
              className="min-h-11 sm:min-h-9"
            >
              {t("cancelButton")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setEmptyPermsConfirmOpen(false);
                void commitSave();
              }}
              className="min-h-11 sm:min-h-9"
            >
              {t("confirmContinueButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Role Confirm Dialog */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deleteConfirmTitle")}</DialogTitle>
            <DialogDescription>
              {t("deleteConfirmBody", { name: role?.name ?? "", count: usersCount })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteConfirmOpen(false)}
              className="min-h-11 sm:min-h-9"
            >
              {t("cancelButton")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!role || saving}
              onClick={() => {
                if (!role) return;
                setDeleteConfirmOpen(false);
                void onDeleteRole(role.id);
              }}
              className="min-h-11 sm:min-h-9"
            >
              {t("deleteButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clone Role Modal */}
      <Dialog open={cloneModalOpen} onOpenChange={setCloneModalOpen}>
        <DialogContent>
          <form onSubmit={handleCloneSubmit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{t("cloneModalTitle")}</DialogTitle>
              <DialogDescription>
                {t("cloneModalBody", { name: role?.name ?? "" })}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="clone-name-input">{t("roleNameLabel")}</Label>
                <Input
                  id="clone-name-input"
                  value={cloneName}
                  onChange={(e) => setCloneName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="clone-slug-input">{t("roleSlugLabel")}</Label>
                <Input
                  id="clone-slug-input"
                  value={cloneSlug}
                  onChange={(e) => setCloneSlug(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="clone-desc-input">{t("roleDescriptionLabel")}</Label>
                <Input
                  id="clone-desc-input"
                  value={cloneDescription}
                  onChange={(e) => setCloneDescription(e.target.value)}
                />
              </div>
              {cloneValidationError && (
                <p className="text-xs text-[var(--color-danger-text)]">{cloneValidationError}</p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCloneModalOpen(false)}
                className="min-h-11 sm:min-h-9"
              >
                {t("cancelButton")}
              </Button>
              <Button type="submit" disabled={saving} className="min-h-11 sm:min-h-9">
                {t("cloneSubmitButton")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
