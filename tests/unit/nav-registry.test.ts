import { describe, expect, it } from "vitest";
import {
  APP_NAV_ITEMS,
  filterDashboardCapabilities,
  filterNavItems,
} from "@/lib/navigation/nav-registry";

describe("nav-registry", () => {
  it("contains only implemented Phase 16 routes (no dead links)", () => {
    expect(APP_NAV_ITEMS.map((i) => i.href)).toEqual([
      "/dashboard",
      "/academic/years",
      "/academic/classes",
      "/academic/subjects",
      "/timetable",
      "/attendance",
      "/assessment",
      "/people/staff",
      "/people/students",
      "/people/parent-requests",
      "/people/import",
      "/people/link-child",
      "/roles",
      "/settings/security",
    ]);
  });

  it("filters nav items by permissions, roles, and enabled features", () => {
    expect(filterNavItems(APP_NAV_ITEMS, ["identity.role.read"], [])).toHaveLength(3);
    expect(filterNavItems(APP_NAV_ITEMS, ["academic.year.manage"], [])).toHaveLength(3);
    expect(filterNavItems(APP_NAV_ITEMS, ["academic.class.read"], [])).toHaveLength(5);
    expect(filterNavItems(APP_NAV_ITEMS, ["people.student.read"], [], ["teacher"])).toHaveLength(3);
    expect(filterNavItems(APP_NAV_ITEMS, ["people.student.read"], [], ["parent"])).toHaveLength(4);
    expect(filterNavItems(APP_NAV_ITEMS, ["people.student.write"], [], ["principal"])).toHaveLength(
      4,
    );
    expect(filterNavItems(APP_NAV_ITEMS, [], [])).toHaveLength(2);
    expect(filterNavItems(APP_NAV_ITEMS, null, null)).toHaveLength(2);
  });

  it("shows Link my child only to parent role and Bulk Import only to write roles", () => {
    const principalNav = filterNavItems(
      APP_NAV_ITEMS,
      ["people.student.read", "people.student.write"],
      [],
      ["principal"],
    ).map((i) => i.id);
    expect(principalNav).not.toContain("people-link-child");
    expect(principalNav).toContain("people-import");

    const parentNav = filterNavItems(APP_NAV_ITEMS, [], [], ["parent"]).map((i) => i.id);
    expect(parentNav).toContain("people-link-child");
    expect(parentNav).not.toContain("people-staff");
    expect(parentNav).not.toContain("people-students");
    expect(parentNav).not.toContain("people-parent-requests");
    expect(parentNav).not.toContain("people-import");
  });

  it("filters dashboard capabilities by custom permission set without relying on role names", () => {
    const customPermissions = ["finance.invoice.read", "people.student.read"];
    const caps = filterDashboardCapabilities(customPermissions, []);
    expect(caps.map((c) => c.id)).toEqual(["people", "finance"]);
  });
});
