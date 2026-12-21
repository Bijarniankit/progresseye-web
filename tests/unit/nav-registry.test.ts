import { describe, expect, it } from "vitest";
import {
  APP_NAV_ITEMS,
  filterDashboardCapabilities,
  filterNavItems,
} from "@/lib/navigation/nav-registry";

describe("nav-registry", () => {
  it("contains only implemented 15a routes (no dead links)", () => {
    expect(APP_NAV_ITEMS.map((i) => i.href)).toEqual([
      "/dashboard",
      "/academic/years",
      "/academic/classes",
      "/academic/subjects",
      "/roles",
      "/settings/security",
    ]);
  });

  it("filters nav items by permissions and enabled features", () => {
    expect(filterNavItems(APP_NAV_ITEMS, ["identity.role.read"], [])).toHaveLength(3);
    expect(filterNavItems(APP_NAV_ITEMS, ["academic.year.manage"], [])).toHaveLength(3);
    expect(filterNavItems(APP_NAV_ITEMS, ["academic.class.read"], [])).toHaveLength(5);
    expect(filterNavItems(APP_NAV_ITEMS, [], [])).toHaveLength(2);
    expect(filterNavItems(APP_NAV_ITEMS, null, null)).toHaveLength(2);
  });

  it("filters dashboard capabilities by custom permission set without relying on role names", () => {
    const customPermissions = ["finance.invoice.read", "people.student.read"];
    const caps = filterDashboardCapabilities(customPermissions, []);
    expect(caps.map((c) => c.id)).toEqual(["people", "finance"]);
  });
});
