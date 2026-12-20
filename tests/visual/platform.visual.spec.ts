import { expect, type Page, test } from "@playwright/test";

const SAMPLE_SCHOOLS = [
  {
    id: "11111111-1111-4111-8111-111111111001",
    name: "Heritage Public Academy",
    slug: "heritage-academy",
    plan: { slug: "growth", name: "Growth" },
    isActive: true,
    createdAt: "2026-11-12T08:30:00.000Z",
    features: [
      { featureKey: "biometric_attendance", isEnabled: false },
      { featureKey: "online_payments", isEnabled: true },
      { featureKey: "transport_gps", isEnabled: false },
      { featureKey: "hostel_management", isEnabled: false },
      { featureKey: "counseling_notes", isEnabled: true },
    ],
  },
];

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((chosen) => {
    window.localStorage.setItem("theme", chosen);
  }, theme);
  await page.emulateMedia({ colorScheme: theme });
}

async function mockPlatformApi(
  page: Page,
  options?: {
    scope?: "platform_2fa_pending" | "platform_2fa_setup_pending";
    schoolsErrorStatus?: number;
  },
) {
  const scope = options?.scope ?? "platform_2fa_pending";
  await page.route("**/api/v1/platform/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/platform/auth/login")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          mustChangePassword: false,
          requires2Fa: true,
          scope,
          temporaryToken: "tmp-platform-jwt",
          expiresIn: 300,
        }),
      });
    }
    if (url.includes("/platform/auth/2fa/setup")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
          uri: "otpauth://totp/ProgressEye%20Platform:ops@progresseye.internal?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=ProgressEye%20Platform",
        }),
      });
    }
    if (url.includes("/platform/auth/2fa/enable")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          accessToken: "platform-access-jwt",
          expiresIn: 900,
          tokenType: "Bearer",
          recoveryCodes: [
            "PE9A-2F4C",
            "PE7B-8D1E",
            "PE3C-6A9F",
            "PE5D-1B7A",
            "PE8E-4C2D",
            "PE1F-9E3B",
          ],
          user: {
            id: "ops-1",
            email: "ops@progresseye.internal",
            firstName: "Vikram",
            lastName: "Rao",
          },
        }),
      });
    }
    if (url.includes("/platform/auth/2fa/verify")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          accessToken: "platform-access-jwt",
          expiresIn: 900,
          tokenType: "Bearer",
          user: {
            id: "ops-1",
            email: "ops@progresseye.internal",
            firstName: "Vikram",
            lastName: "Rao",
          },
        }),
      });
    }
    if (url.includes("/platform/schools")) {
      if (options?.schoolsErrorStatus) {
        return route.fulfill({
          status: options.schoolsErrorStatus,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "FORBIDDEN_INSUFFICIENT_PERMISSIONS" }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: SAMPLE_SCHOOLS, total: 1, page: 1, limit: 20 }),
      });
    }
    return route.fulfill({ status: 200, body: "{}" });
  });
}

test.describe("Phase 14d Platform Console — Visual Baselines", () => {
  for (const vp of [
    { name: "360", width: 360, height: 800 },
    { name: "1280", width: 1280, height: 800 },
  ] as const) {
    for (const theme of ["light", "dark"] as const) {
      test(`/platform/login ${vp.name}px ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await setTheme(page, theme);
        await page.goto("/platform/login", { waitUntil: "networkidle" });
        await expect(page).toHaveScreenshot(`platform-login-${vp.name}-${theme}.png`, {
          animations: "disabled",
          fullPage: true,
        });
      });

      test(`/platform/schools ${vp.name}px ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await setTheme(page, theme);
        await mockPlatformApi(page);
        await page.goto("/platform/login", { waitUntil: "networkidle" });
        await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
        await page.getByLabel("Password").fill("PlatformPass123!");
        await page.getByRole("button", { name: "Continue" }).click();
        await page.waitForURL("**/platform/2fa");
        await page.getByLabel("Authenticator or recovery code").fill("123456");
        await page.getByRole("button", { name: "Verify & enter console" }).click();
        await page.waitForURL("**/platform/schools");
        await page.getByText("Heritage Public Academy").waitFor();

        await expect(page).toHaveScreenshot(`platform-schools-${vp.name}-${theme}.png`, {
          animations: "disabled",
          fullPage: true,
          mask: [page.locator('[aria-live="off"]')],
        });
      });
    }
  }

  for (const theme of ["light", "dark"] as const) {
    test(`/platform/2fa recovery-codes 1280px ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await setTheme(page, theme);
      await mockPlatformApi(page, { scope: "platform_2fa_setup_pending" });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("PlatformPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL("**/platform/2fa");
      await page.locator("#platform-manual-secret").waitFor();
      await page.getByLabel("6-digit authenticator code").fill("123456");
      await page.getByRole("button", { name: "Enable two-factor authentication" }).click();
      await page.getByRole("heading", { name: "Save your platform recovery codes" }).waitFor();

      await expect(page).toHaveScreenshot(`platform-recovery-codes-1280-${theme}.png`, {
        animations: "disabled",
        fullPage: true,
      });
    });

    test(`/platform/schools access-denied 1280px ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await setTheme(page, theme);
      await mockPlatformApi(page, { schoolsErrorStatus: 403 });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("PlatformPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL("**/platform/2fa");
      await page.getByLabel("Authenticator or recovery code").fill("123456");
      await page.getByRole("button", { name: "Verify & enter console" }).click();
      await page.waitForURL("**/platform/schools");
      await page.getByRole("heading", { name: "Access denied" }).waitFor();

      await expect(page).toHaveScreenshot(`platform-access-denied-1280-${theme}.png`, {
        animations: "disabled",
        fullPage: true,
        mask: [page.locator('[aria-live="off"]')],
      });
    });
  }
});
