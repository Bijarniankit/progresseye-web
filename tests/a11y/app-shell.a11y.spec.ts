import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const APP_ROUTES = ["/dashboard", "/settings/security"] as const;

test.describe("Phase 14b App Shell Routes — Accessibility (Light & Dark)", () => {
  for (const routePath of APP_ROUTES) {
    for (const theme of ["light", "dark"] as const) {
      test(`has zero serious or critical a11y violations on ${routePath} in ${theme} mode`, async ({
        page,
      }) => {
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
          return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
        });

        await page.goto(routePath);
        await page.waitForLoadState("networkidle");
        await page.evaluate((th) => {
          document.documentElement.classList.remove("light", "dark");
          document.documentElement.classList.add(th);
        }, theme);
        await page.waitForTimeout(200);

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();

        const seriousOrCritical = results.violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical",
        );
        expect(seriousOrCritical).toEqual([]);
      });
    }
  }
});
