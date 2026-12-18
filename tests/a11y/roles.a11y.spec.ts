import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const SAMPLE_ROLES = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    name: "Principal",
    slug: "principal",
    description: "Full admin",
    isSystem: true,
    permissionsCount: 3,
    usersCount: 1,
    requires2Fa: true,
    createdAt: "2026-11-10T09:00:00.000Z",
    updatedAt: "2026-12-10T09:00:00.000Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    name: "Fee Coordinator",
    slug: "fee-coordinator",
    description: "Handles student fees",
    isSystem: false,
    permissionsCount: 2,
    usersCount: 2,
    requires2Fa: false,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-17T08:00:00.000Z",
  },
];

async function setupRolesMocks(
  page: Page,
  options?: {
    effectivePermissions?: string[];
    updateErrorStatus?: 403 | 409 | null;
  },
) {
  const effectivePermissions = options?.effectivePermissions ?? [
    "identity.role.read",
    "identity.role.create",
    "identity.role.update",
    "identity.role.delete",
    "identity.role.assign",
    "identity.user.read",
    "identity.user.update",
    "tenancy.invite.create",
    "finance.invoice.read",
  ];

  await page.addInitScript(() => {
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  });

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes("/auth/refresh")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ accessToken: "mock-jwt", expiresIn: 900 }),
      });
    }
    if (url.includes("/auth/me")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "u-actor",
          email: "asha@heritage.edu",
          firstName: "Asha",
          lastName: "Mehta",
          roles: ["principal"],
          isTwoFactorEnabled: true,
        }),
      });
    }
    if (url.includes("/effective-permissions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ permissions: effectivePermissions, roles: ["principal"] }),
      });
    }
    if (url.includes("/features/enabled")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ enabledFeatures: [] }),
      });
    }
    if (url.includes("/identity/permissions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { code: "identity.role.read", module: "identity", description: "Read roles" },
          { code: "finance.invoice.read", module: "finance", description: "View fee invoices" },
          { code: "finance.payment.pay", module: "finance", description: "Parent self-pay" },
        ]),
      });
    }
    if (url.match(/\/identity\/roles\/[^/?]+$/) && method === "PUT") {
      if (options?.updateErrorStatus === 409) {
        return route.fulfill({
          status: 409,
          contentType: "application/problem+json",
          body: JSON.stringify({
            type: "/errors/CONFLICT",
            title: "Conflict",
            status: 409,
            detail: "Role modified concurrently",
            code: "CONFLICT",
            timestamp: "2026-12-18T00:00:00.000Z",
          }),
        });
      }
      if (options?.updateErrorStatus === 403) {
        return route.fulfill({
          status: 403,
          contentType: "application/problem+json",
          body: JSON.stringify({
            type: "/errors/PRIVILEGE_ESCALATION_PREVENTED",
            title: "Forbidden",
            status: 403,
            detail: "Escalation",
            code: "PRIVILEGE_ESCALATION_PREVENTED",
            blockedPermissions: ["identity.role.read"],
            timestamp: "2026-12-18T00:00:00.000Z",
          }),
        });
      }
    }
    if (url.match(/\/identity\/roles\/[^/?]+$/) && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "11111111-1111-4111-8111-111111111103",
          name: "Fee Coordinator",
          slug: "fee-coordinator",
          description: "Handles student fees",
          isSystem: false,
          permissions: ["identity.role.read"],
          requires2Fa: false,
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-17T08:00:00.000Z",
        }),
      });
    }
    if (url.includes("/identity/roles") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SAMPLE_ROLES),
      });
    }
    if (url.includes("/identity/users")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              id: "u-actor",
              firstName: "Asha",
              lastName: "Mehta",
              email: "asha@heritage.edu",
              isActive: true,
              isTwoFactorEnabled: true,
              roleSlugs: ["principal"],
              createdAt: "2026-12-01T00:00:00.000Z",
            },
            {
              id: "u-inactive",
              firstName: "Neha",
              lastName: "Former",
              email: "neha@heritage.edu",
              isActive: false,
              isTwoFactorEnabled: false,
              roleSlugs: ["fee-coordinator"],
              createdAt: "2026-12-01T00:00:00.000Z",
            },
          ],
          total: 2,
          page: 1,
          limit: 20,
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((th) => {
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.classList.add(th);
  }, theme);
  await page.waitForTimeout(200);
}

async function assertNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const seriousOrCritical = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(seriousOrCritical).toEqual([]);
}

test.describe("Phase 14c /roles — Accessibility (Light & Dark)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`main /roles view passes axe in ${theme} mode`, async ({ page }) => {
      await setupRolesMocks(page);
      await page.goto("/roles?role=11111111-1111-4111-8111-111111111103");
      await page.getByRole("heading", { name: "Permission matrix", exact: true }).waitFor();
      await setTheme(page, theme);
      await assertNoSeriousViolations(page);
    });

    test(`escalation error banner and Not held rows pass axe in ${theme} mode`, async ({
      page,
    }) => {
      await setupRolesMocks(page, { updateErrorStatus: 403 });
      await page.goto("/roles?role=11111111-1111-4111-8111-111111111103");
      await page.getByRole("heading", { name: "Permission matrix", exact: true }).waitFor();
      await setTheme(page, theme);
      await page.getByRole("checkbox", { name: /finance\.invoice\.read/i }).click();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Privilege escalation prevented").waitFor();
      await assertNoSeriousViolations(page);
    });

    test(`409 stale-conflict banner passes axe in ${theme} mode`, async ({ page }) => {
      await setupRolesMocks(page, { updateErrorStatus: 409 });
      await page.goto("/roles?role=11111111-1111-4111-8111-111111111103");
      await page.getByRole("heading", { name: "Permission matrix", exact: true }).waitFor();
      await setTheme(page, theme);
      await page.getByRole("checkbox", { name: /finance\.invoice\.read/i }).click();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Role updated by another administrator").waitFor();
      await assertNoSeriousViolations(page);
    });

    test(`delete confirm dialog passes axe in ${theme} mode`, async ({ page }) => {
      await setupRolesMocks(page);
      await page.goto("/roles?role=11111111-1111-4111-8111-111111111103");
      await page.getByRole("heading", { name: "Permission matrix", exact: true }).waitFor();
      await setTheme(page, theme);
      await page.getByRole("button", { name: "Delete role" }).click();
      await page.getByText("Delete custom role?").waitFor();
      await assertNoSeriousViolations(page);
    });

    test(`users tab passes axe in ${theme} mode`, async ({ page }) => {
      await setupRolesMocks(page);
      await page.goto("/roles?tab=users");
      await page.getByText("School user directory").waitFor();
      await setTheme(page, theme);
      await assertNoSeriousViolations(page);
    });

    test(`users permission-missing state passes axe in ${theme} mode`, async ({ page }) => {
      await setupRolesMocks(page, { effectivePermissions: ["identity.role.read"] });
      await page.goto("/roles?tab=users");
      await page.getByText("User directory unavailable").waitFor();
      await setTheme(page, theme);
      await assertNoSeriousViolations(page);
    });
  }
});
