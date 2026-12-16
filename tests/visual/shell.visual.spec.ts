import { expect, test } from "@playwright/test";

const SHELL_VIEWPORTS = [
  { name: "360", width: 360, height: 800 },
  { name: "768", width: 768, height: 1024 },
  { name: "1024", width: 1024, height: 768 },
  { name: "1280", width: 1280, height: 800 },
] as const;

const SHELL_ROUTES = ["/dashboard", "/settings/security"] as const;

test.describe("Phase 14b App Shell — Visual Baselines", () => {
  for (const routePath of SHELL_ROUTES) {
    for (const vp of SHELL_VIEWPORTS) {
      for (const theme of ["light", "dark"] as const) {
        test(`${routePath} ${vp.name}px ${theme}`, async ({ page }) => {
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
                  permissions: ["identity.role.read", "finance.invoice.read"],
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

          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.goto(routePath, { waitUntil: "networkidle" });
          await page.evaluate((th) => {
            document.documentElement.classList.remove("light", "dark");
            document.documentElement.classList.add(th);
          }, theme);
          await page.waitForTimeout(250);

          const slug = routePath.replace(/\//g, "-").replace(/^-/, "");
          await expect(page).toHaveScreenshot(`${slug}-${vp.name}-${theme}.png`, {
            fullPage: true,
          });
        });
      }
    }
  }
});
