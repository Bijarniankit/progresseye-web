import { describe, expect, it } from "vitest";
import {
  APP_NAV_ITEMS,
  filterDashboardCapabilities,
  filterNavItems,
} from "@/lib/navigation/nav-registry";

describe("nav-registry", () => {
  it("contains only implemented 14b routes (no dead links)", () => {
    expect(APP_NAV_ITEMS.map((i) => i.href)).toEqual(["/dashboard", "/settings/security"]);
  });

  it("filters nav items by permissions and enabled features", () => {
    const sample = [
      ...APP_NAV_ITEMS,
      {
        id: "roles",
        href: "/dashboard" as const,
        labelKey: "navDashboard" as const,
        icon: "dashboard" as const,
        requiredPermissions: ["identity.role.read"],
        requiredFeature: "rbac",
      },
    ];

    expect(filterNavItems(sample, ["identity.role.read"], ["rbac"])).toHaveLength(3);
    expect(filterNavItems(sample, ["identity.role.read"], [])).toHaveLength(2);
    expect(filterNavItems(sample, null, null)).toHaveLength(2);
  });

  it("filters dashboard capabilities by custom permission set without relying on role names", () => {
    const customPermissions = ["finance.invoice.read", "people.student.read"];
    const caps = filterDashboardCapabilities(customPermissions, []);
    expect(caps.map((c) => c.id)).toEqual(["people", "finance"]);
  });
});
