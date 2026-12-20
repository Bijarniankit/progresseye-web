import AxeBuilder from "@axe-core/playwright";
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

async function assertNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

async function mockPlatformApi(
  page: Page,
  options?: {
    loginScope?:
      | "platform_pwd_change_pending"
      | "platform_2fa_setup_pending"
      | "platform_2fa_pending";
    loginStatus?: number;
    schoolsErrorStatus?: number;
    schoolsErrorCode?: string;
    expiredOnSetup?: boolean;
  },
) {
  const scope = options?.loginScope ?? "platform_2fa_pending";
  await page.route("**/api/v1/platform/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/platform/auth/login")) {
      if (options?.loginStatus === 429) {
        return route.fulfill({
          status: 429,
          headers: { "Retry-After": "45" },
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          mustChangePassword: scope === "platform_pwd_change_pending",
          requires2Fa: true,
          scope,
          temporaryToken: "tmp-platform-jwt",
          expiresIn: scope === "platform_pwd_change_pending" ? 900 : 300,
        }),
      });
    }
    if (url.includes("/platform/auth/2fa/setup")) {
      if (options?.expiredOnSetup) {
        return route.fulfill({
          status: 401,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "UNAUTHORIZED" }),
        });
      }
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
          recoveryCodes: ["PE9A-2F4C", "PE7B-8D1E", "PE3C-6A9F", "PE5D-1B7A"],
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
          body: JSON.stringify({
            code: options.schoolsErrorCode ?? "FORBIDDEN_INSUFFICIENT_PERMISSIONS",
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: SAMPLE_SCHOOLS, total: 1, page: 1, limit: 20 }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

async function enterSchoolsConsole(page: Page) {
  await page.goto("/platform/login", { waitUntil: "networkidle" });
  await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
  await page.getByLabel("Password").fill("PlatformPass123!");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/platform/2fa");
  await page.getByLabel("Authenticator or recovery code").fill("123456");
  await page.getByRole("button", { name: "Verify & enter console" }).click();
  await page.waitForURL("**/platform/schools");
  await page.getByText("Heritage Public Academy").waitFor();
}

test.describe("Phase 14d Platform Console Accessibility (Light & Dark)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`/platform/login (default + 429 cooldown) (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPlatformApi(page, { loginStatus: 429 });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await assertNoAxeViolations(page);

      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("PlatformPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByText(/Too many attempts/i).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/platform/first-login (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPlatformApi(page, { loginScope: "platform_pwd_change_pending" });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("TempPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL("**/platform/first-login");
      await page.getByRole("heading", { name: "Set your permanent platform password" }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/platform/2fa challenge mode (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPlatformApi(page, { loginScope: "platform_2fa_pending" });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("PlatformPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL("**/platform/2fa");
      await page.getByRole("heading", { name: "Verify your platform identity" }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/platform/2fa setup mode & recovery-code view (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPlatformApi(page, { loginScope: "platform_2fa_setup_pending" });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("PlatformPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL("**/platform/2fa");
      await page.locator("#platform-manual-secret").waitFor();
      await assertNoAxeViolations(page);

      await page.getByLabel("6-digit authenticator code").fill("123456");
      await page.getByRole("button", { name: "Enable two-factor authentication" }).click();
      await page.getByRole("heading", { name: "Save your platform recovery codes" }).waitFor();
      await assertNoAxeViolations(page);
    });

    test(`expired 2FA setup window restarts login with notice (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPlatformApi(page, {
        loginScope: "platform_2fa_setup_pending",
        expiredOnSetup: true,
      });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("PlatformPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL("**/platform/login");
      await page
        .getByText("Your 2FA verification window expired. Sign in again to continue.")
        .waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/platform/schools list and dialogs (provision, feature confirm, invite, reseed confirm) (${theme})`, async ({
      page,
    }) => {
      await setTheme(page, theme);
      await mockPlatformApi(page, { loginScope: "platform_2fa_pending" });
      await enterSchoolsConsole(page);
      await assertNoAxeViolations(page);

      // Provision dialog
      await page.getByRole("button", { name: "Provision school" }).click();
      await page.getByRole("dialog").waitFor();
      await assertNoAxeViolations(page);
      await page.getByRole("button", { name: "Cancel" }).click();

      // Feature confirm dialog
      await page
        .getByRole("switch", { name: "Biometric Attendance for Heritage Public Academy" })
        .click();
      await page.getByRole("dialog").waitFor();
      await assertNoAxeViolations(page);
      await page.getByRole("button", { name: "Cancel" }).click();

      // Invite principal dialog
      await page.getByRole("button", { name: "Invite principal" }).click();
      await page.getByRole("dialog").waitFor();
      await assertNoAxeViolations(page);
      await page.getByRole("button", { name: "Cancel" }).click();

      // Reseed confirm dialog
      await page.getByRole("button", { name: "Reseed roles" }).click();
      await page.getByRole("dialog").waitFor();
      await assertNoAxeViolations(page);
    });

    test(`/platform/schools access-denied view (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await mockPlatformApi(page, {
        loginScope: "platform_2fa_pending",
        schoolsErrorStatus: 403,
        schoolsErrorCode: "FORBIDDEN_INSUFFICIENT_PERMISSIONS",
      });
      await page.goto("/platform/login", { waitUntil: "networkidle" });
      await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
      await page.getByLabel("Password").fill("PlatformPass123!");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL("**/platform/2fa");
      await page.getByLabel("Authenticator or recovery code").fill("123456");
      await page.getByRole("button", { name: "Verify & enter console" }).click();
      await page.waitForURL("**/platform/schools");
      await page.getByRole("heading", { name: "Access denied" }).waitFor();
      await assertNoAxeViolations(page);
    });
  }
});
