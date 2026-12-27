"use client";

import { AlertCircle, CheckCircle2, MailPlus, ShieldOff } from "lucide-react";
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
import type { RoleActionError, RoleItem, StaffInviteResult } from "./roles-types";

export interface StaffProfileOption {
  id: string;
  firstName: string;
  lastName: string;
  designation?: string | null;
  userId?: string | null;
}

export interface StaffInvitePanelProps {
  canInvite: boolean;
  roles: readonly RoleItem[];
  staffProfiles?: readonly StaffProfileOption[];
  submitting: boolean;
  result: StaffInviteResult | null;
  actionError: RoleActionError | null;
  onSubmitInvite: (payload: {
    email: string;
    roleId: string;
    firstName?: string;
    lastName?: string;
    staffProfileId?: string;
  }) => void | Promise<void>;
}

const INVITABLE_EXCLUDED_SLUGS = new Set(["principal", "student", "parent"]);
const NO_STAFF_PROFILE = "__none__";

export function StaffInvitePanel({
  canInvite,
  roles,
  staffProfiles = [],
  submitting,
  result,
  actionError,
  onSubmitInvite,
}: StaffInvitePanelProps) {
  const t = useTranslations("app.roles");
  const invitableRoles = React.useMemo(
    () => roles.filter((r) => !INVITABLE_EXCLUDED_SLUGS.has(r.slug)),
    [roles],
  );
  const unlinkedStaff = React.useMemo(
    () => staffProfiles.filter((s) => !s.userId),
    [staffProfiles],
  );

  const [email, setEmail] = React.useState("");
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [roleId, setRoleId] = React.useState("");
  const [staffProfileId, setStaffProfileId] = React.useState<string>(NO_STAFF_PROFILE);
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [roleError, setRoleError] = React.useState<string | null>(null);

  const emailRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!roleId && invitableRoles.length > 0) {
      setRoleId(invitableRoles[0]?.id ?? "");
    }
  }, [invitableRoles, roleId]);

  if (!canInvite) {
    return (
      <div className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 shadow-[var(--shadow-e1)] flex items-start gap-3">
        <ShieldOff className="h-5 w-5 shrink-0 mt-0.5 text-[var(--color-text-muted)]" />
        <p className="text-sm text-[var(--color-text-muted)]">{t("inviteMissingPermissionBody")}</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setRoleError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailError(t("inviteEmailInvalid"));
      emailRef.current?.focus();
      return;
    }

    if (!roleId) {
      setRoleError(t("inviteRoleRequired"));
      return;
    }

    await onSubmitInvite({
      email: trimmedEmail,
      roleId,
      ...(firstName.trim() ? { firstName: firstName.trim() } : {}),
      ...(lastName.trim() ? { lastName: lastName.trim() } : {}),
      ...(staffProfileId !== NO_STAFF_PROFILE ? { staffProfileId } : {}),
    });
  };

  return (
    <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 sm:p-6 shadow-[var(--shadow-e1)] space-y-5 max-w-2xl">
      <div className="space-y-1">
        <h2 className="font-display text-base font-semibold text-[var(--color-text)]">
          {t("inviteSectionTitle")}
        </h2>
        <p className="text-xs text-[var(--color-text-muted)]">{t("inviteSectionBody")}</p>
      </div>

      {actionError && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[var(--radius-lg)] border border-[var(--color-status-danger)] bg-[var(--color-wash-peach)] p-4 text-sm text-[var(--color-danger-text)] flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              {actionError.kind === "escalation" ? t("escalationTitle") : t("genericErrorTitle")}
            </p>
            {actionError.blockedPermissions && actionError.blockedPermissions.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {actionError.blockedPermissions.map((code) => (
                  <li
                    key={code}
                    className="rounded-[var(--radius-sm)] border border-[var(--color-status-danger)] bg-[var(--color-surface-card)] px-2 py-0.5 text-xs font-mono text-[var(--color-danger-text)]"
                  >
                    {code}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Generic non-enumerating confirmation: NEVER echoes email address as proof of delivery */}
      {result && (
        <div
          role="status"
          className="rounded-[var(--radius-lg)] border border-[var(--color-badge-success-border)] bg-[var(--color-badge-success-bg)] p-4 text-sm text-[var(--color-badge-success-text)] flex items-start gap-2.5"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium">{result.message}</p>
            <p className="text-xs opacity-90">
              {t("inviteExpiresLabel", {
                date: new Date(result.expiresAt).toLocaleString(),
              })}
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="invite-email-input">{t("inviteEmailLabel")}</Label>
          <Input
            id="invite-email-input"
            ref={emailRef}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "invite-email-error" : undefined}
            className="min-h-11 sm:min-h-10"
          />
          {emailError && (
            <p id="invite-email-error" className="text-xs text-[var(--color-danger-text)]">
              {emailError}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="invite-first-name">{t("inviteFirstNameLabel")}</Label>
            <Input
              id="invite-first-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="min-h-11 sm:min-h-10"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invite-last-name">{t("inviteLastNameLabel")}</Label>
            <Input
              id="invite-last-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="min-h-11 sm:min-h-10"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="invite-role-select">{t("inviteRoleLabel")}</Label>
          <Select value={roleId} onValueChange={setRoleId}>
            <SelectTrigger
              id="invite-role-select"
              aria-describedby={roleError ? "invite-role-error" : undefined}
              className="min-h-11 sm:min-h-10"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {invitableRoles.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.name} ({r.slug})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {roleError && (
            <p id="invite-role-error" className="text-xs text-[var(--color-danger-text)]">
              {roleError}
            </p>
          )}
        </div>

        {unlinkedStaff.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="invite-staff-profile-select">{t("inviteStaffProfileLabel")}</Label>
            <Select
              value={staffProfileId}
              onValueChange={(nextId) => {
                setStaffProfileId(nextId);
                if (nextId !== NO_STAFF_PROFILE) {
                  const chosen = unlinkedStaff.find((s) => s.id === nextId);
                  if (chosen) {
                    if (!firstName.trim()) setFirstName(chosen.firstName);
                    if (!lastName.trim()) setLastName(chosen.lastName);
                  }
                }
              }}
            >
              <SelectTrigger id="invite-staff-profile-select" className="min-h-11 sm:min-h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_STAFF_PROFILE}>{t("inviteStaffProfileNone")}</SelectItem>
                {unlinkedStaff.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.firstName} {s.lastName}
                    {s.designation ? ` (${s.designation})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="pt-2">
          <Button type="submit" disabled={submitting} className="min-h-11 sm:min-h-10">
            <MailPlus className="h-4 w-4 mr-1.5" />
            {submitting ? t("inviteSubmitting") : t("inviteSubmitButton")}
          </Button>
        </div>
      </form>
    </section>
  );
}
