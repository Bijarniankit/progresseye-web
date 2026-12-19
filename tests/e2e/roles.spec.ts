import { expect, type Page, test } from "@playwright/test";

async function mockRolesWorkspace(page: Page) {
  await page.addInitScript(() => {
    document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
  });

  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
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
        body: JSON.stringify({
          permissions: ["identity.role.read", "identity.role.update", "identity.user.read"],
          roles: ["principal"],
        }),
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
        ]),
      });
    }
    if (url.includes("/identity/roles/99999999-9999-4999-8999-999999999999")) {
      return route.fulfill({
        status: 404,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "/errors/NOT_FOUND",
          title: "Not Found",
          status: 404,
          detail: "Role not found",
          code: "NOT_FOUND",
          timestamp: "2026-12-18T00:00:00.000Z",
        }),
      });
    }
    if (url.match(/\/identity\/roles\/[^/?]+$/)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "11111111-1111-4111-8111-111111111103",
          name: "Fee Coordinator",
          slug: "fee-coordinator",
          description: "Handles fees",
          isSystem: false,
          permissions: ["identity.role.read"],
          requires2Fa: false,
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-17T08:00:00.000Z",
        }),
      });
    }
    if (url.includes("/identity/roles")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "11111111-1111-4111-8111-111111111103",
            name: "Fee Coordinator",
            slug: "fee-coordinator",
            description: "Handles fees",
            isSystem: false,
            permissionsCount: 1,
            usersCount: 1,
            requires2Fa: false,
            createdAt: "2026-12-01T10:00:00.000Z",
            updatedAt: "2026-12-17T08:00:00.000Z",
          },
        ]),
      });
    }
    if (url.includes("/identity/users")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], total: 0, page: 1, limit: 20 }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

test.describe("Phase 14c /roles Layout, Hygiene & URL State", () => {
  test("/roles loads with zero console errors, page errors, or duplicate Roles & Access heading and keeps tabs on one row at 360px", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await mockRolesWorkspace(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/roles", { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Permission matrix", exact: true }).waitFor();

    // Only one visible "Roles & Access" heading on mobile, user menu accessible name includes name
    expect(await page.locator("h1", { hasText: "Roles & Access" }).count()).toBe(1);
    expect(
      await page.getByRole("button", { name: /Asha Mehta\s*\(User menu\)/i }).isVisible(),
    ).toBe(true);

    // Tabs stay compact (>= 44px height) on a single horizontal strip (identical y)
    const tabBoxes = await page.locator('[role="tab"]').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), height: Math.round(r.height) };
      }),
    );
    expect(tabBoxes).toHaveLength(3);
    expect(tabBoxes.every((b) => b.height >= 44 && b.top === tabBoxes[0]?.top)).toBe(true);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("directory user search stays out of URL while tab updates via nuqs, and unknown ?role= renders Role not found", async ({
    page,
  }) => {
    await mockRolesWorkspace(page);
    await page.goto("/roles?role=99999999-9999-4999-8999-999999999999", {
      waitUntil: "networkidle",
    });
    await page.getByText("Role not found").waitFor();

    await page.getByRole("tab", { name: "Directory & Assignments" }).click();
    await page.waitForFunction(() => window.location.search.includes("tab=users"));

    await page.getByLabel("Search users in current session").fill("secret@heritage.edu");
    await page.waitForTimeout(200);
    expect(page.url()).not.toContain("secret");
  });

  test("unauthenticated /roles?role=<id> redirects to /login without the role id in the visible URL", async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/refresh", async (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          type: "https://httpstatuses.com/401",
          title: "Unauthorized",
          status: 401,
          detail: "Unauthorized",
          code: "UNAUTHORIZED",
        }),
      }),
    );

    await page.goto("/roles?role=99999999-9999-4999-8999-999999999999", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForURL((url) => url.pathname === "/login");
    const finalUrl = new URL(page.url());
    expect(finalUrl.pathname).toBe("/login");
    expect(finalUrl.search).toBe("");
    expect(page.url()).not.toContain("99999999-9999-4999-8999-999999999999");
  });
});
