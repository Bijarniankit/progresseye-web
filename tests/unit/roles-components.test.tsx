import enMessages from "@messages/en.json";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { RoleDesignerWorkspace } from "@/components/roles/role-designer-workspace";
import { RoleEditorPanel } from "@/components/roles/role-editor-panel";
import { RoleUsersPanel } from "@/components/roles/role-users-panel";
import type {
  DirectoryUserItem,
  PermissionCatalogItem,
  RoleDetail,
  RoleItem,
} from "@/components/roles/roles-types";
import { StaffInvitePanel } from "@/components/roles/staff-invite-panel";

function wrapIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>
  );
}

const CATALOG: PermissionCatalogItem[] = [
  { code: "identity.role.read", module: "identity", description: ["Read roles"] },
  { code: "identity.role.update", module: "identity", description: ["Update roles"] },
  { code: "finance.invoice.read", module: "finance", description: ["Read invoices"] },
  { code: "finance.payment.pay", module: "finance", description: ["Parent self-pay"] },
  { code: "platform.school.read", module: "platform", description: ["Platform read"] },
];

const CUSTOM_ROLE: RoleDetail = {
  id: "role-custom-1",
  name: "Fee Coordinator",
  slug: "fee-coordinator",
  description: ["Handles fees"],
  isSystem: false,
  permissions: ["identity.role.read", "finance.invoice.read"],
  requires2Fa: false,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-17T08:00:00.000Z",
};

const ROLES_LIST: RoleItem[] = [
  {
    id: "role-sys-1",
    name: "Principal",
    slug: "principal",
    description: ["Full admin"],
    isSystem: true,
    permissionsCount: 38,
    usersCount: 1,
    requires2Fa: true,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "role-custom-1",
    name: "Fee Coordinator",
    slug: "fee-coordinator",
    description: ["Handles fees"],
    isSystem: false,
    permissionsCount: 2,
    usersCount: 3,
    requires2Fa: false,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-17T08:00:00.000Z",
  },
];

describe("RoleEditorPanel & RoleDesignerWorkspace", () => {
  it("groups permissions dynamically by module, excludes platform.*, and formats user plurals", () => {
    render(
      wrapIntl(
        <RoleDesignerWorkspace
          effectivePermissions={[
            "identity.role.read",
            "identity.role.update",
            "finance.invoice.read",
          ]}
          actorRoles={["principal"]}
          actorUserId="u-actor"
          roles={ROLES_LIST}
          selectedRoleDetail={CUSTOM_ROLE}
          permissionsCatalog={CATALOG}
          users={[]}
          totalUsers={0}
          tab="roles"
          q=""
          moduleFilter=""
          selectedRoleParam={CUSTOM_ROLE.id}
          page={1}
          limit={20}
          userSearch=""
          onTabChange={vi.fn()}
          onQChange={vi.fn()}
          onModuleFilterChange={vi.fn()}
          onSelectRole={vi.fn()}
          onClearRoleSelection={vi.fn()}
          onPageChange={vi.fn()}
          onUserSearchChange={vi.fn()}
          onReloadRole={vi.fn()}
          onSaveRole={vi.fn()}
          onCloneRole={vi.fn()}
          onDeleteRole={vi.fn()}
          onAssignRole={vi.fn()}
          onUnassignRole={vi.fn()}
          onDeactivateUser={vi.fn()}
          onSubmitInvite={vi.fn()}
        />,
      ),
    );

    expect(screen.queryByText("platform.school.read")).toBeNull();
    expect(screen.getByText("finance.invoice.read")).toBeDefined();
    expect(screen.getByText(/1 user$/)).toBeDefined();
    expect(screen.getByText(/3 users$/)).toBeDefined();
    expect(screen.getByLabelText("Built-in role, read-only")).toBeDefined();
    expect(screen.getByText("2FA not required")).toBeDefined();
  });

  it("handles escalation state with disabled unheld checkboxes, Save disabled while blocked row checked, and Remove blocked permissions action", () => {
    const onClearBlockedError = vi.fn();
    const onSaveRole = vi.fn();
    render(
      wrapIntl(
        <RoleEditorPanel
          mode="edit"
          role={{ ...CUSTOM_ROLE, permissions: ["identity.role.read"] }}
          usersCount={3}
          groupedPermissions={[
            {
              module: "finance",
              permissions: [
                { code: "finance.invoice.read", module: "finance", description: ["Read invoices"] },
                {
                  code: "finance.payment.pay",
                  module: "finance",
                  description: ["Parent self-pay"],
                },
              ],
            },
          ]}
          actorPermissions={["identity.role.read"]}
          isOwnRole={false}
          canCreate
          canUpdate
          canDelete
          saving={false}
          actionError={{
            kind: "escalation",
            blockedPermissions: ["finance.invoice.read"],
          }}
          actionSuccess={null}
          initialDraftPermissions={["identity.role.read", "finance.invoice.read"]}
          onClearBlockedError={onClearBlockedError}
          onReloadRole={vi.fn()}
          onSaveRole={onSaveRole}
          onCloneRole={vi.fn()}
          onDeleteRole={vi.fn()}
        />,
      ),
    );

    // Unheld unchecked permission checkbox is disabled with inline helper text
    const unheldCheckbox = screen.getByRole("checkbox", { name: /finance\.payment\.pay/i });
    expect((unheldCheckbox as HTMLInputElement).disabled).toBe(true);
    expect(
      screen.getAllByText("You can't grant a permission you don't hold").length,
    ).toBeGreaterThan(0);

    // Save stays disabled while blocked row is still checked
    const saveBtn = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    expect(screen.getByText("Remove blocked permissions before saving.")).toBeDefined();

    // Clicking Remove blocked permissions unchecks blocked code and clears error callback
    fireEvent.click(screen.getByRole("button", { name: "Remove blocked permissions" }));
    expect(onClearBlockedError).toHaveBeenCalledTimes(1);
    const blockedCheckbox = screen.getByRole("checkbox", {
      name: /finance\.invoice\.read/i,
    }) as HTMLInputElement;
    expect(blockedCheckbox.getAttribute("aria-checked")).toBe("false");
  });

  it("shows server-recalculation note on unsaved permission edit and requires confirm dialog before saving zero permissions", () => {
    const onSaveRole = vi.fn();
    render(
      wrapIntl(
        <RoleEditorPanel
          mode="edit"
          role={{ ...CUSTOM_ROLE, permissions: ["finance.invoice.read"], requires2Fa: false }}
          usersCount={1}
          groupedPermissions={[
            {
              module: "finance",
              permissions: [
                { code: "finance.invoice.read", module: "finance", description: ["Read invoices"] },
              ],
            },
          ]}
          actorPermissions={["finance.invoice.read"]}
          isOwnRole={false}
          canCreate={false}
          canUpdate
          canDelete={false}
          saving={false}
          actionError={null}
          actionSuccess={null}
          onReloadRole={vi.fn()}
          onSaveRole={onSaveRole}
          onCloneRole={vi.fn()}
          onDeleteRole={vi.fn()}
        />,
      ),
    );

    // Uncheck the sole permission -> diff shows -1 removed & dirty 2FA note appears
    fireEvent.click(screen.getByRole("checkbox", { name: /finance\.invoice\.read/i }));
    expect(
      screen.getByText("2FA requirements will be recalculated by the server on save."),
    ).toBeDefined();
    expect(screen.getByText("-1 removed")).toBeDefined();

    // Submit with 0 permissions opens confirm dialog naming consequence
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onSaveRole).not.toHaveBeenCalled();
    expect(screen.getByText("Save role with zero permissions?")).toBeDefined();
    expect(screen.getByText(/removes all workspace access/i)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onSaveRole).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onSaveRole).toHaveBeenCalledTimes(1);
    expect(onSaveRole).toHaveBeenCalledWith(
      expect.objectContaining({
        permissionCodes: [],
        expectedUpdatedAt: CUSTOM_ROLE.updatedAt,
      }),
    );
  });

  it("renders 409 stale-edit banner with Reload latest role button", () => {
    const onReloadRole = vi.fn();
    render(
      wrapIntl(
        <RoleEditorPanel
          mode="edit"
          role={CUSTOM_ROLE}
          usersCount={2}
          groupedPermissions={[]}
          actorPermissions={["identity.role.update"]}
          isOwnRole={false}
          canCreate={false}
          canUpdate
          canDelete={false}
          saving={false}
          actionError={{ kind: "conflict" }}
          actionSuccess={null}
          onReloadRole={onReloadRole}
          onSaveRole={vi.fn()}
          onCloneRole={vi.fn()}
          onDeleteRole={vi.fn()}
        />,
      ),
    );

    expect(screen.getByText("Role updated by another administrator")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Reload latest role" }));
    expect(onReloadRole).toHaveBeenCalledTimes(1);
  });

  it("locks system and own roles with visible helper text instead of tooltip-only hints", () => {
    render(
      wrapIntl(
        <RoleEditorPanel
          mode="edit"
          role={{ ...CUSTOM_ROLE, isSystem: false, slug: "my-custom-role" }}
          usersCount={1}
          groupedPermissions={[]}
          actorPermissions={["identity.role.update"]}
          isOwnRole
          canCreate={false}
          canUpdate
          canDelete
          saving={false}
          actionError={null}
          actionSuccess={null}
          onReloadRole={vi.fn()}
          onSaveRole={vi.fn()}
          onCloneRole={vi.fn()}
          onDeleteRole={vi.fn()}
        />,
      ),
    );

    expect(
      screen.getByText("Cosmetic guard: you cannot modify or delete your own assigned role."),
    ).toBeDefined();
    expect(
      (screen.getByRole("button", { name: "Delete role" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

describe("RoleUsersPanel & StaffInvitePanel", () => {
  const USERS: DirectoryUserItem[] = [
    {
      id: "u-self",
      firstName: "Asha",
      lastName: "Admin",
      email: "asha@school.edu",
      isActive: true,
      isTwoFactorEnabled: true,
      roleSlugs: ["principal"],
      createdAt: "2026-12-01T00:00:00.000Z",
    },
    {
      id: "u-inactive",
      firstName: "Neha",
      lastName: "Former",
      email: "neha@school.edu",
      isActive: false,
      isTwoFactorEnabled: false,
      roleSlugs: ["fee-coordinator"],
      createdAt: "2026-12-01T00:00:00.000Z",
    },
  ];

  it("shows permission-missing card when lacking identity.user.read", () => {
    render(
      wrapIntl(
        <RoleUsersPanel
          canReadUsers={false}
          canAssignRoles={false}
          canDeactivateUsers={false}
          currentUserId="u-self"
          roles={ROLES_LIST}
          users={[]}
          totalUsers={0}
          page={1}
          limit={20}
          userSearch=""
          loadingUsers={false}
          busy={false}
          actionError={null}
          actionSuccess={null}
          onUserSearchChange={vi.fn()}
          onPageChange={vi.fn()}
          onAssignRole={vi.fn()}
          onUnassignRole={vi.fn()}
          onDeactivateUser={vi.fn()}
        />,
      ),
    );

    expect(screen.getByText("User directory unavailable")).toBeDefined();
    expect(screen.queryByLabelText("Search users in current session")).toBeNull();
  });

  it("renders inactive badge in directory, self-assign helper, and confirm dialogs on unassign & deactivate", () => {
    const onUnassignRole = vi.fn();
    const onDeactivateUser = vi.fn();

    render(
      wrapIntl(
        <RoleUsersPanel
          canReadUsers
          canAssignRoles
          canDeactivateUsers
          currentUserId="u-self"
          roles={ROLES_LIST}
          users={[
            ...USERS,
            {
              id: "u-other-active",
              firstName: "Rohan",
              lastName: "Staff",
              email: "rohan@school.edu",
              isActive: true,
              isTwoFactorEnabled: true,
              roleSlugs: ["fee-coordinator"],
              createdAt: "2026-12-01T00:00:00.000Z",
            },
          ]}
          totalUsers={3}
          page={1}
          limit={20}
          userSearch=""
          loadingUsers={false}
          busy={false}
          actionError={null}
          actionSuccess={null}
          onUserSearchChange={vi.fn()}
          onPageChange={vi.fn()}
          onAssignRole={vi.fn()}
          onUnassignRole={onUnassignRole}
          onDeactivateUser={onDeactivateUser}
        />,
      ),
    );

    expect(screen.getByText("Inactive")).toBeDefined();
    expect(
      screen.getByText("Cannot assign roles to your own account (CANNOT_SELF_ASSIGN_ROLE)."),
    ).toBeDefined();

    fireEvent.click(screen.getAllByRole("button", { name: "Unassign fee-coordinator" })[0]!);
    expect(screen.getByText("Unassign role from user?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Unassign" }));
    expect(onUnassignRole).toHaveBeenCalledWith({
      userId: "u-inactive",
      roleId: "role-custom-1",
    });

    const deactivateButtons = screen.getAllByRole("button", { name: "Deactivate" });
    // u-self and u-inactive disabled; u-other-active enabled
    expect((deactivateButtons[0] as HTMLButtonElement).disabled).toBe(true);
    expect((deactivateButtons[1] as HTMLButtonElement).disabled).toBe(true);
    expect((deactivateButtons[2] as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(deactivateButtons[2]!);
    expect(screen.getByText("Deactivate user account?")).toBeDefined();
    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" }).pop()!);
    expect(onDeactivateUser).toHaveBeenCalledWith("u-other-active");
  });

  it("hides create, clone, update, delete, assign, deactivate, and invite controls when lacking those permissions", () => {
    render(
      wrapIntl(
        <RoleDesignerWorkspace
          effectivePermissions={["identity.role.read", "identity.user.read"]}
          actorRoles={["viewer"]}
          actorUserId="u-self"
          roles={ROLES_LIST}
          selectedRoleDetail={CUSTOM_ROLE}
          permissionsCatalog={CATALOG}
          users={USERS}
          totalUsers={2}
          tab="roles"
          q=""
          moduleFilter=""
          selectedRoleParam={CUSTOM_ROLE.id}
          page={1}
          limit={20}
          userSearch=""
          onTabChange={vi.fn()}
          onQChange={vi.fn()}
          onModuleFilterChange={vi.fn()}
          onSelectRole={vi.fn()}
          onClearRoleSelection={vi.fn()}
          onPageChange={vi.fn()}
          onUserSearchChange={vi.fn()}
          onReloadRole={vi.fn()}
          onSaveRole={vi.fn()}
          onCloneRole={vi.fn()}
          onDeleteRole={vi.fn()}
          onAssignRole={vi.fn()}
          onUnassignRole={vi.fn()}
          onDeactivateUser={vi.fn()}
          onSubmitInvite={vi.fn()}
        />,
      ),
    );

    expect(screen.queryByRole("button", { name: "New custom role" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clone" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete role" })).toBeNull();

    render(
      wrapIntl(
        <RoleUsersPanel
          canReadUsers
          canAssignRoles={false}
          canDeactivateUsers={false}
          currentUserId="u-self"
          roles={ROLES_LIST}
          users={USERS}
          totalUsers={2}
          page={1}
          limit={20}
          userSearch=""
          loadingUsers={false}
          busy={false}
          actionError={null}
          actionSuccess={null}
          onUserSearchChange={vi.fn()}
          onPageChange={vi.fn()}
          onAssignRole={vi.fn()}
          onUnassignRole={vi.fn()}
          onDeactivateUser={vi.fn()}
        />,
      ),
    );
    expect(screen.queryByText("Assign role to active user")).toBeNull();
    expect(screen.queryByRole("button", { name: "Unassign fee-coordinator" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Deactivate" })).toBeNull();

    render(
      wrapIntl(
        <StaffInvitePanel
          canInvite={false}
          roles={ROLES_LIST}
          submitting={false}
          result={null}
          actionError={null}
          onSubmitInvite={vi.fn()}
        />,
      ),
    );
    expect(
      screen.getByText("Sending staff invitations requires the tenancy.invite.create permission."),
    ).toBeDefined();
  });

  it("disables editing and deletion on built-in system roles with visible helper text", () => {
    render(
      wrapIntl(
        <RoleEditorPanel
          mode="edit"
          role={{
            id: "role-sys-1",
            name: "Principal",
            slug: "principal",
            description: ["Full admin"],
            isSystem: true,
            permissions: ["identity.role.read"],
            requires2Fa: true,
            createdAt: "2026-11-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
          }}
          usersCount={1}
          groupedPermissions={[
            {
              module: "identity",
              permissions: [
                { code: "identity.role.read", module: "identity", description: ["Read roles"] },
              ],
            },
          ]}
          actorPermissions={["identity.role.read", "identity.role.update"]}
          isOwnRole={false}
          canCreate
          canUpdate
          canDelete
          saving={false}
          actionError={null}
          actionSuccess={null}
          onReloadRole={vi.fn()}
          onSaveRole={vi.fn()}
          onCloneRole={vi.fn()}
          onDeleteRole={vi.fn()}
        />,
      ),
    );

    expect(
      screen.getByText("Built-in system roles are read-only and cannot be edited or deleted."),
    ).toBeDefined();
    expect(
      (screen.getByRole("button", { name: "Delete role" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("includes active non-self users and excludes inactive users in the role assignment picker", () => {
    render(
      wrapIntl(
        <RoleUsersPanel
          canReadUsers
          canAssignRoles
          canDeactivateUsers
          currentUserId="u-self"
          roles={ROLES_LIST}
          users={[
            ...USERS,
            {
              id: "u-active-staff",
              firstName: "Rohan",
              lastName: "Staff",
              email: "rohan@school.edu",
              isActive: true,
              isTwoFactorEnabled: true,
              roleSlugs: ["fee-coordinator"],
              createdAt: "2026-12-02T00:00:00.000Z",
            },
          ]}
          totalUsers={3}
          page={1}
          limit={20}
          userSearch=""
          loadingUsers={false}
          busy={false}
          actionError={null}
          actionSuccess={null}
          onUserSearchChange={vi.fn()}
          onPageChange={vi.fn()}
          onAssignRole={vi.fn()}
          onUnassignRole={vi.fn()}
          onDeactivateUser={vi.fn()}
        />,
      ),
    );

    fireEvent.click(screen.getByLabelText("Active school user"));
    expect(screen.getAllByText(/Rohan Staff \(rohan@school\.edu\)/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("option", { name: /Neha Former/i })).toBeNull();
    const selfOption = screen.getByRole("option", { name: /Asha Admin/i });
    expect(selfOption.getAttribute("aria-disabled")).toBe("true");
  });

  it("StaffInvitePanel shows generic confirmation and expiry without echoing email address", () => {
    render(
      wrapIntl(
        <StaffInvitePanel
          canInvite
          roles={ROLES_LIST}
          submitting={false}
          result={{
            email: "secret-staff@school.edu",
            expiresAt: "2026-12-25T10:00:00.000Z",
            message: "If eligible, an invitation has been dispatched.",
          }}
          actionError={null}
          onSubmitInvite={vi.fn()}
        />,
      ),
    );

    expect(screen.getByText("If eligible, an invitation has been dispatched.")).toBeDefined();
    expect(screen.getByText(/Invitation expires:/)).toBeDefined();
    expect(screen.queryByText(/secret-staff@school\.edu/)).toBeNull();
  });
});
