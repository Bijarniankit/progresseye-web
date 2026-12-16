import { expect, test } from "@playwright/test";

async function mockAppRoutes(page: import("@playwright/test").Page) {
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
          id: "u-1",
          email: "principal@heritage.edu",
          firstName: "Pat",
          lastName: "Principal",
          roles: ["principal"],
          isTwoFactorEnabled: true,
        }),
      });
    }
    if (url.includes("/effective-permissions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ permissions: ["identity.role.read"], roles: ["principal"] }),
      });
    }
    if (url.includes("/features/enabled")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ enabledFeatures: [] }),
      });
    }
    if (url.includes("/auth/sessions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          sessions: [
            {
              id: "sess-1",
              clientType: "web",
              userAgent: null,
              ipAddress: null,
              createdAt: "2026-12-16T00:00:00Z",
              expiresAt: "2026-12-23T00:00:00Z",
              isCurrent: true,
            },
          ],
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

test.describe("Phase 14b Shell 360px Top Bar, Touch Targets & Clean Console", () => {
  test("top bar controls are >= 44x44 and page title fits without truncation at 360px", async ({
    page,
  }) => {
    await mockAppRoutes(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });

    const heading = page.locator("header h1");
    await expect(heading).toHaveText("Dashboard");

    for (const pattern of [/Open navigation menu/i, /Notifications/i, /User menu/i]) {
      const btn = page.getByRole("button", { name: pattern });
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box, `Missing boundingBox for ${pattern}`).not.toBeNull();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });

  for (const routePath of ["/dashboard", "/settings/security"] as const) {
    test(`${routePath} produces zero console errors, page errors, or hydration warnings`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error" || /hydration|did not match|MISSING_MESSAGE/i.test(msg.text())) {
          consoleErrors.push(msg.text());
        }
      });
      page.on("pageerror", (err) => {
        pageErrors.push(err.message);
      });

      await mockAppRoutes(page);
      await page.goto(routePath, { waitUntil: "networkidle" });

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  }
});
