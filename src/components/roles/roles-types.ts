import { ApiProblemError } from "@/lib/api/client";
import type {
  PermissionCatalogItemDto,
  RoleDetailDto,
  RoleListItemDto,
  StaffInviteResponseDto,
  UserListResponseDtoItemsItem,
} from "@/lib/api/generated/model";

export type RoleItem = RoleListItemDto;
export type RoleDetail = RoleDetailDto;
export type PermissionCatalogItem = PermissionCatalogItemDto;
export type DirectoryUserItem = UserListResponseDtoItemsItem;
export type StaffInviteResult = StaffInviteResponseDto;

export type RolesTab = "roles" | "users" | "invites";

export type RoleActionErrorKind =
  | "conflict"
  | "escalation"
  | "last_admin"
  | "self_assign"
  | "system_immutable"
  | "platform_forbidden"
  | "generic";

export interface RoleActionError {
  kind: RoleActionErrorKind;
  blockedPermissions?: string[];
  message?: string;
}

/**
 * Normalizes Orval's union/array emission (`string[] | string | null`) for nullable schema fields.
 */
export function readDescriptionText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

/**
 * Maps an API ProblemDetails error strictly by machine ErrorCode (never matching on detail).
 */
export function mapProblemToRoleActionError(error: unknown): RoleActionError {
  if (error instanceof ApiProblemError) {
    const code = error.problem.code;
    if (code === "CONFLICT") {
      return { kind: "conflict" };
    }
    if (code === "PRIVILEGE_ESCALATION_PREVENTED") {
      return {
        kind: "escalation",
        blockedPermissions: error.problem.blockedPermissions ?? [],
      };
    }
    if (code === "CANNOT_REMOVE_LAST_ADMIN") {
      return { kind: "last_admin" };
    }
    if (code === "CANNOT_SELF_ASSIGN_ROLE") {
      return { kind: "self_assign" };
    }
    if (code === "SYSTEM_ROLE_IMMUTABLE") {
      return { kind: "system_immutable" };
    }
    if (code === "PLATFORM_PERMISSION_FORBIDDEN") {
      return { kind: "platform_forbidden" };
    }
  }
  return { kind: "generic" };
}

/**
 * Computes added and removed permission sets between saved and draft selections.
 */
export function computePermissionDiff(
  savedPermissions: readonly string[],
  draftPermissions: readonly string[],
): { added: string[]; removed: string[] } {
  const savedSet = new Set(savedPermissions);
  const draftSet = new Set(draftPermissions);

  const added = draftPermissions.filter((code) => !savedSet.has(code)).sort();
  const removed = savedPermissions.filter((code) => !draftSet.has(code)).sort();

  return { added, removed };
}

/**
 * Groups tenant permissions dynamically by API `module`, excluding platform.* codes.
 */
export function groupPermissionsByModule(
  catalog: readonly PermissionCatalogItem[],
): Array<{ module: string; permissions: PermissionCatalogItem[] }> {
  const byModule = new Map<string, PermissionCatalogItem[]>();
  for (const item of catalog) {
    if (item.code.startsWith("platform.")) continue;
    const existing = byModule.get(item.module) ?? [];
    existing.push(item);
    byModule.set(item.module, existing);
  }
  return Array.from(byModule.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([module, permissions]) => ({
      module,
      permissions: [...permissions].sort((a, b) => a.code.localeCompare(b.code)),
    }));
}
