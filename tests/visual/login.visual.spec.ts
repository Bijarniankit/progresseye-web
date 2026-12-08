import path from "node:path";
import { expect, test } from "@playwright/test";

const artifactDir = "C:/Users/ankit/.gemini/antigravity/brain/372d7063-5f3e-4649-9080-0274d00a3078";

const viewports = [
  { name: "mobile-360", width: 360, height: 800 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1280", width: 1280, height: 900 },
];

test.describe("Auth /login — Visual QA Screenshots", () => {
  for (const vp of viewports) {
    test(`captures /login at ${vp.name} in Light and Dark mode`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/login");
      await page.waitForLoadState("networkidle");

      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((th) => {
          document.documentElement.classList.remove("light", "dark");
          document.documentElement.classList.add(th);
        }, theme);
        await page.waitForTimeout(250);

        const isOverflowing = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(isOverflowing).toBe(false);

        const outPath = path.join(artifactDir, `login-${vp.name}-${theme}.png`);
        await page.screenshot({ path: outPath, fullPage: true });
      }
    });
  }
});
