import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const AUTH_ROUTES = [
  "/forgot-password",
  "/reset-password",
  "/reset-password#token=axe-test-token",
  "/verify-email",
  "/verify-email#token=axe-test-token",
  "/first-login",
  "/join-school",
  "/join-school#token=axe-test-token",
  "/2fa/setup",
  "/2fa/verify",
  "/2fa/recovery",
] as const;

test.describe("Phase 14a-2 Auth Routes — Accessibility (Light & Dark)", () => {
  for (const route of AUTH_ROUTES) {
    for (const theme of ["light", "dark"] as const) {
      test(`has zero serious or critical a11y violations on ${route} in ${theme} mode`, async ({
        page,
      }) => {
        await page.goto(route);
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
