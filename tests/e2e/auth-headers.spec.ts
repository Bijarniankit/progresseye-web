import { expect, test } from "@playwright/test";

const TOKEN_BEARING_ROUTES = ["/reset-password", "/verify-email", "/join-school"] as const;

test.describe("Phase 14a-2 Token-Bearing Routes — Security Headers & Robots", () => {
  for (const route of TOKEN_BEARING_ROUTES) {
    test(`${route} sets Referrer-Policy: no-referrer and noindex`, async ({ page }) => {
      const response = await page.goto(route, { waitUntil: "networkidle" });
      expect(response).not.toBeNull();
      expect(response?.headers()["referrer-policy"]).toBe("no-referrer");

      const robotsContent = await page.locator('meta[name="robots"]').getAttribute("content");
      expect(robotsContent).toContain("noindex");
    });
  }
});
