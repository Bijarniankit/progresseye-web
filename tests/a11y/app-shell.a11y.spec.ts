import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const APP_ROUTES = ["/dashboard", "/settings/security"] as const;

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
        body: JSON.stringify({
          permissions: ["identity.role.read"],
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
    if (url.includes("/auth/sessions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          sessions: [
            {
              id: "sess-1",
              clientType: "web",
              userAgent: "Playwright",
              ipAddress: "127.0.0.1",
              createdAt: "2026-12-16T00:00:00Z",
              expiresAt: "2026-12-23T00:00:00Z",
              isCurrent: true,
            },
          ],
        }),
      });
    }
    if (url.includes("/auth/2fa/recovery/regenerate")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ recoveryCodes: ["AXE-1111", "AXE-2222"] }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

async function assertNoSeriousViolations(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const seriousOrCritical = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(seriousOrCritical).toEqual([]);
}

async function setTheme(page: import("@playwright/test").Page, theme: "light" | "dark") {
  await page.evaluate((th) => {
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.classList.add(th);
  }, theme);
  await page.waitForTimeout(200);
}

test.describe("Phase 14b App Shell Routes — Accessibility (Light & Dark)", () => {
  for (const routePath of APP_ROUTES) {
    for (const theme of ["light", "dark"] as const) {
      test(`has zero serious or critical a11y violations on ${routePath} in ${theme} mode`, async ({
        page,
      }) => {
        await mockAppRoutes(page);
        await page.goto(routePath);
        await page.waitForLoadState("networkidle");
        await setTheme(page, theme);
        await assertNoSeriousViolations(page);
      });
    }
  }

  for (const theme of ["light", "dark"] as const) {
    test(`user menu open passes axe in ${theme} mode`, async ({ page }) => {
      await mockAppRoutes(page);
      await page.goto("/dashboard");
      await page.waitForLoadState("networkidle");
      await setTheme(page, theme);
      await page.getByRole("button", { name: /User menu/i }).click();
      await assertNoSeriousViolations(page);
    });

    test(`mobile drawer open passes axe at 360px in ${theme} mode`, async ({ page }) => {
      await mockAppRoutes(page);
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto("/dashboard");
      await page.waitForLoadState("networkidle");
      await setTheme(page, theme);
      await page.getByRole("button", { name: "Open navigation menu" }).click();
      await assertNoSeriousViolations(page);
    });

    test(`confirm dialog open passes axe in ${theme} mode`, async ({ page }) => {
      await mockAppRoutes(page);
      await page.goto("/dashboard");
      await page.waitForLoadState("networkidle");
      await setTheme(page, theme);
      await page.getByRole("button", { name: /User menu/i }).click();
      await page.getByRole("menuitem", { name: "Sign out everywhere" }).click();
      await assertNoSeriousViolations(page);
    });

    test(`recovery-codes display passes axe on /settings/security in ${theme} mode`, async ({
      page,
    }) => {
      await mockAppRoutes(page);
      await page.goto("/settings/security");
      await page.waitForLoadState("networkidle");
      await setTheme(page, theme);
      await page.locator("#regen-password").fill("ValidPass123!");
      await page.getByRole("button", { name: "Regenerate recovery codes" }).click();
      await page.getByRole("button", { name: "Confirm" }).click();
      await page.getByText("AXE-1111").waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      await assertNoSeriousViolations(page);
    });
  }
});
