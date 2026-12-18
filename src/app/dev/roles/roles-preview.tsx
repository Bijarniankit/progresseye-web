"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { AppShell } from "@/components/app/app-shell";
import { RoleDesignerWorkspace } from "@/components/roles/role-designer-workspace";
import type {
  DirectoryUserItem,
  PermissionCatalogItem,
  RoleActionError,
  RoleDetail,
  RoleItem,
  RolesTab,
  StaffInviteResult,
} from "@/components/roles/roles-types";
import type { AppNavItem } from "@/lib/navigation/nav-registry";

type PreviewState =
  | "default"
  | "diff_preview"
  | "stale_conflict"
  | "empty_perms_confirm"
  | "escalation_error"
  | "destructive_confirm"
  | "users"
  | "no_user_read"
  | "invites"
  | "role_not_found";

const PREVIEW_NAV: readonly AppNavItem[] = [
  { id: "dashboard", href: "/dashboard", labelKey: "navDashboard", icon: "dashboard" },
  { id: "roles", href: "/roles", labelKey: "navRoles", icon: "roles" },
  { id: "security", href: "/settings/security", labelKey: "navSecurity", icon: "security" },
];

const PREVIEW_ROLES: readonly RoleItem[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    name: "Principal",
    slug: "principal",
    description: ["Full school operational administration."],
    isSystem: true,
    permissionsCount: 38,
    usersCount: 1,
    requires2Fa: true,
    createdAt: "2026-11-10T09:00:00.000Z",
    updatedAt: "2026-12-10T09:00:00.000Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    name: "Accountant",
    slug: "accountant",
    description: ["Billing, fee collection, and financial ledgers."],
    isSystem: true,
    permissionsCount: 8,
    usersCount: 2,
    requires2Fa: true,
    createdAt: "2026-11-10T09:00:00.000Z",
    updatedAt: "2026-12-10T09:00:00.000Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    name: "Fee Coordinator",
    slug: "fee-coordinator",
    description: ["Manages day-to-day fee receipts and student balances."],
    isSystem: false,
    permissionsCount: 4,
    usersCount: 3,
    requires2Fa: false,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-17T08:00:00.000Z",
  },
];

const PREVIEW_DETAILS: Record<string, RoleDetail> = {
  "11111111-1111-4111-8111-111111111101": {
    id: "11111111-1111-4111-8111-111111111101",
    name: "Principal",
    slug: "principal",
    description: ["Full school operational administration."],
    isSystem: true,
    permissions: [
      "identity.role.read",
      "identity.role.create",
      "identity.role.update",
      "identity.role.delete",
      "identity.role.assign",
      "identity.user.read",
      "identity.user.update",
      "tenancy.invite.create",
      "finance.invoice.read",
      "finance.payment.record",
    ],
    requires2Fa: true,
    createdAt: "2026-11-10T09:00:00.000Z",
    updatedAt: "2026-12-10T09:00:00.000Z",
  },
  "11111111-1111-4111-8111-111111111102": {
    id: "11111111-1111-4111-8111-111111111102",
    name: "Accountant",
    slug: "accountant",
    description: ["Billing, fee collection, and financial ledgers."],
    isSystem: true,
    permissions: ["finance.invoice.read", "finance.payment.record"],
    requires2Fa: true,
    createdAt: "2026-11-10T09:00:00.000Z",
    updatedAt: "2026-12-10T09:00:00.000Z",
  },
  "11111111-1111-4111-8111-111111111103": {
    id: "11111111-1111-4111-8111-111111111103",
    name: "Fee Coordinator",
    slug: "fee-coordinator",
    description: ["Manages day-to-day fee receipts and student balances."],
    isSystem: false,
    permissions: ["finance.invoice.read", "people.student.read"],
    requires2Fa: false,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-17T08:00:00.000Z",
  },
};

const PREVIEW_CATALOG: readonly PermissionCatalogItem[] = [
  {
    code: "identity.role.read",
    module: "identity",
    description: ["View roles and permission grants"],
  },
  {
    code: "identity.role.create",
    module: "identity",
    description: ["Create custom roles or clone existing roles"],
  },
  {
    code: "identity.role.update",
    module: "identity",
    description: ["Edit custom role details and permissions"],
  },
  {
    code: "identity.role.delete",
    module: "identity",
    description: ["Delete custom roles"],
  },
  {
    code: "identity.role.assign",
    module: "identity",
    description: ["Assign or unassign roles to users"],
  },
  {
    code: "identity.user.read",
    module: "identity",
    description: ["View school user directory and active status"],
  },
  {
    code: "identity.user.update",
    module: "identity",
    description: ["Deactivate school users"],
  },
  {
    code: "tenancy.invite.create",
    module: "tenancy",
    description: ["Send staff onboarding invitations"],
  },
  {
    code: "finance.invoice.read",
    module: "finance",
    description: ["View student fee invoices"],
  },
  {
    code: "finance.payment.record",
    module: "finance",
    description: ["Record offline or counter payments"],
  },
  {
    code: "people.student.read",
    module: "people",
    description: ["View student roster profiles"],
  },
];

const PREVIEW_USERS: readonly DirectoryUserItem[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    firstName: "Asha",
    lastName: "Mehta",
    email: "asha@heritage.edu",
    isActive: true,
    isTwoFactorEnabled: true,
    roleSlugs: ["principal"],
    createdAt: "2026-11-12T08:00:00.000Z",
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    firstName: "Rohan",
    lastName: "Kulkarni",
    email: "rohan@heritage.edu",
    isActive: true,
    isTwoFactorEnabled: true,
    roleSlugs: ["fee-coordinator"],
    createdAt: "2026-11-15T08:00:00.000Z",
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    firstName: "Neha",
    lastName: "Verma",
    email: "neha.former@heritage.edu",
    isActive: false,
    isTwoFactorEnabled: false,
    roleSlugs: ["fee-coordinator"],
    createdAt: "2026-10-02T08:00:00.000Z",
  },
];

export function RolesPreview() {
  const tShell = useTranslations("app.shell");
  const [previewState, setPreviewState] = React.useState<PreviewState>("default");
  const [q, setQ] = React.useState("");
  const [moduleFilter, setModuleFilter] = React.useState("");
  const [selectedRoleId, setSelectedRoleId] = React.useState(
    "11111111-1111-4111-8111-111111111103",
  );
  const [tab, setTab] = React.useState<RolesTab>("roles");
  const [page, setPage] = React.useState(1);
  const [userSearch, setUserSearch] = React.useState("");
  const [roleError, setRoleError] = React.useState<RoleActionError | null>(null);
  const [inviteResult, setInviteResult] = React.useState<StaffInviteResult | null>(null);

  React.useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("state");
    if (
      param === "default" ||
      param === "diff_preview" ||
      param === "stale_conflict" ||
      param === "empty_perms_confirm" ||
      param === "escalation_error" ||
      param === "destructive_confirm" ||
      param === "users" ||
      param === "no_user_read" ||
      param === "invites" ||
      param === "role_not_found"
    ) {
      setPreviewState(param);
    }
  }, []);

  React.useEffect(() => {
    setSelectedRoleId("11111111-1111-4111-8111-111111111103");
    if (previewState === "users" || previewState === "no_user_read") {
      setTab("users");
      setRoleError(null);
      setInviteResult(null);
    } else if (previewState === "invites") {
      setTab("invites");
      setRoleError(null);
      setInviteResult({
        email: "new.staff@heritage.edu",
        expiresAt: "2026-12-25T10:00:00.000Z",
        message: "If eligible, an invitation has been dispatched.",
      });
    } else {
      setTab("roles");
      setInviteResult(null);
      if (previewState === "stale_conflict") {
        setRoleError({ kind: "conflict" });
      } else if (previewState === "escalation_error") {
        setRoleError({
          kind: "escalation",
          blockedPermissions: ["tenancy.invite.create", "identity.role.assign"],
        });
      } else {
        setRoleError(null);
      }
    }
  }, [previewState]);

  const effectivePermissions =
    previewState === "no_user_read"
      ? [
          "identity.role.read",
          "identity.role.create",
          "identity.role.update",
          "identity.role.delete",
        ]
      : previewState === "escalation_error"
        ? [
            "identity.role.read",
            "identity.role.create",
            "identity.role.update",
            "identity.role.delete",
            "identity.user.read",
            "identity.user.update",
            "finance.invoice.read",
            "finance.payment.record",
            "people.student.read",
          ]
        : [
            "identity.role.read",
            "identity.role.create",
            "identity.role.update",
            "identity.role.delete",
            "identity.role.assign",
            "identity.user.read",
            "identity.user.update",
            "tenancy.invite.create",
            "finance.invoice.read",
            "finance.payment.record",
            "people.student.read",
          ];

  const filteredUsers = React.useMemo(() => {
    const s = userSearch.trim().toLowerCase();
    if (!s) return PREVIEW_USERS;
    return PREVIEW_USERS.filter(
      (u) =>
        `${u.firstName} ${u.lastName}`.toLowerCase().includes(s) ||
        u.email.toLowerCase().includes(s),
    );
  }, [userSearch]);

  const initialDraftPermissions =
    previewState === "diff_preview"
      ? ["finance.invoice.read", "finance.payment.record", "identity.role.read"]
      : previewState === "escalation_error"
        ? [
            "finance.invoice.read",
            "people.student.read",
            "tenancy.invite.create",
            "identity.role.assign",
          ]
        : previewState === "empty_perms_confirm"
          ? []
          : undefined;

  const initialModal =
    previewState === "empty_perms_confirm"
      ? "empty_perms"
      : previewState === "destructive_confirm"
        ? "delete_confirm"
        : null;

  return (
    <AppShell
      navItems={PREVIEW_NAV}
      pageTitle={tShell("navRoles")}
      activeHref="/roles"
      schoolSlug="heritage-academy"
      user={{
        email: "asha@heritage.edu",
        firstName: "Asha",
        lastName: "Mehta",
        roles: ["principal"],
      }}
      onLogout={() => {}}
      onLogoutAll={() => {}}
    >
      <RoleDesignerWorkspace
        key={`${previewState}-${selectedRoleId}`}
        effectivePermissions={effectivePermissions}
        actorRoles={["principal"]}
        actorUserId="22222222-2222-4222-8222-222222222201"
        roles={PREVIEW_ROLES}
        selectedRoleDetail={
          previewState === "role_not_found" ? null : (PREVIEW_DETAILS[selectedRoleId] ?? null)
        }
        roleNotFound={previewState === "role_not_found"}
        permissionsCatalog={PREVIEW_CATALOG}
        users={filteredUsers}
        totalUsers={filteredUsers.length}
        tab={tab}
        q={q}
        moduleFilter={moduleFilter}
        selectedRoleParam={selectedRoleId}
        page={page}
        limit={20}
        userSearch={userSearch}
        roleError={roleError}
        inviteResult={inviteResult}
        initialPreviewOpenModal={initialModal}
        initialDraftPermissions={initialDraftPermissions}
        onClearBlockedError={() => setRoleError(null)}
        onTabChange={setTab}
        onQChange={setQ}
        onModuleFilterChange={setModuleFilter}
        onSelectRole={(id) => {
          setPreviewState("default");
          setSelectedRoleId(id);
        }}
        onClearRoleSelection={() => setPreviewState("default")}
        onPageChange={setPage}
        onUserSearchChange={setUserSearch}
        onReloadRole={() => setPreviewState("default")}
        onSaveRole={() => {}}
        onCloneRole={() => {}}
        onDeleteRole={() => {}}
        onAssignRole={() => {}}
        onUnassignRole={() => {}}
        onDeactivateUser={() => {}}
        onSubmitInvite={() => {}}
      />
    </AppShell>
  );
}
