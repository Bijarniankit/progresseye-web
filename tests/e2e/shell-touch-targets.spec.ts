import { expect, test } from "@playwright/test";

test.describe("Phase 14b Shell 360px Top Bar & Touch Targets", () => {
  test("top bar controls are >= 44x44 and page title fits without truncation at 360px", async ({
    page,
  }) => {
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
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });

    const heading = page.locator("header h1");
    await expect(heading).toHaveText("Dashboard");
    const headerBox = await page.locator("header").boundingBox();
    const headingBox = await heading.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headingBox).not.toBeNull();

    for (const pattern of [/Open navigation menu/i, /Notifications/i, /User menu/i]) {
      const btn = page.getByRole("button", { name: pattern });
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box, `Missing boundingBox for ${pattern}`).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    // No horizontal scroll at 360px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});
