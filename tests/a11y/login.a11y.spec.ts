import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Auth /login — Accessibility (Light & Dark)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`has zero serious or critical a11y violations on /login in ${theme} mode`, async ({
      page,
    }) => {
      await page.goto("/login");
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
});
