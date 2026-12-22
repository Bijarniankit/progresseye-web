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

async function mockPlatformLoginAndSchools(
  page: Page,
  options?: { scope?: string; schoolsStatus?: number; schoolsErrorCode?: string },
) {
  const scope = options?.scope ?? "platform_2fa_pending";
  await page.route("**/api/v1/platform/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/platform/auth/login")) {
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
      if (options?.schoolsStatus && options.schoolsStatus >= 400) {
        return route.fulfill({
          status: options.schoolsStatus,
          contentType: "application/problem+json",
          body: JSON.stringify({
            code: options.schoolsErrorCode ?? "UNAUTHORIZED",
            detail: "PlatformGuard rejection",
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: SAMPLE_SCHOOLS,
          total: 1,
          page: 1,
          limit: 20,
        }),
      });
    }
    return route.fulfill({ status: 404, body: "{}" });
  });
}

test.describe("Phase 14d Platform Console E2E", () => {
  test("preview query parameters have no effect on production /platform/* routes", async ({
    page,
  }) => {
    await page.goto("/platform/login?initialRateLimitSeconds=45");
    await expect(page.getByRole("heading", { name: "Platform Console sign in" })).toBeVisible();
    await expect(page.getByText(/Too many attempts/i)).toHaveCount(0);

    await page.goto("/platform/2fa?disableAutoRedirect=true&initialExpired=true");
    await page.waitForURL("**/platform/login");

    await page.goto("/platform/schools?initialPreviewModal=provision");
    await page.waitForURL("**/platform/login");
  });

  test("reload clears in-memory platform pending and access tokens and returns to /platform/login", async ({
    page,
  }) => {
    await mockPlatformLoginAndSchools(page, { scope: "platform_pwd_change_pending" });
    await page.goto("/platform/login");
    await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
    await page.getByLabel("Password").fill("TempPass123!");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/platform/first-login");

    await page.reload();
    await page.waitForURL("**/platform/login");

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockPlatformLoginAndSchools(page, { scope: "platform_2fa_pending" });
    await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
    await page.getByLabel("Password").fill("PermPass123!@#");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/platform/2fa");

    await page.reload();
    await page.waitForURL("**/platform/login");

    await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
    await page.getByLabel("Password").fill("PermPass123!@#");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/platform/2fa");
    await page.getByLabel("Authenticator or recovery code").fill("123456");
    await page.getByRole("button", { name: "Verify & enter console" }).click();
    await page.waitForURL("**/platform/schools");
    await expect(page.getByText("Heritage Public Academy")).toBeVisible();

    await page.reload();
    await page.waitForURL("**/platform/login");
  });

  test("isolates platform console from tenant nav/cookies and signs out cleanly on PlatformGuard 401 without calling tenant logout", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.cookie = "pe_last_school_slug=tenant-cookie-school; Path=/";
    });
    let tenantAuthTouched = false;
    await page.route("**/api/v1/auth/**", async (route) => {
      tenantAuthTouched = true;
      await route.fulfill({ status: 200, body: "{}" });
    });

    await mockPlatformLoginAndSchools(page, { scope: "platform_2fa_pending" });
    await page.goto("/platform/login");
    await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
    await page.getByLabel("Password").fill("PermPass123!@#");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/platform/2fa");
    await page.getByLabel("Authenticator or recovery code").fill("123456");
    await page.getByRole("button", { name: "Verify & enter console" }).click();
    await page.waitForURL("**/platform/schools");

    await expect(page.getByRole("link", { name: "Roles & Access" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Security Settings" })).toHaveCount(0);
    await expect(page.getByText("tenant-cookie-school")).toHaveCount(0);

    // Next schools refetch returns 401 PlatformGuard failure -> redirects to /platform/login with notice, no tenant auth call
    tenantAuthTouched = false;
    await page.unroute("**/api/v1/platform/**");
    await mockPlatformLoginAndSchools(page, {
      scope: "platform_2fa_pending",
      schoolsStatus: 401,
      schoolsErrorCode: "UNAUTHORIZED",
    });
    await page.getByLabel("Search active schools").fill("her");
    await page.waitForURL("**/platform/login");
    await expect(
      page.getByText("Your platform administrator session expired. Sign in again to continue."),
    ).toBeVisible();
    expect(tenantAuthTouched).toBe(false);
  });

  test("preserves provision draft across /platform/schools -> /platform/login -> /platform/schools without reload, and clears on reload", async ({
    page,
  }) => {
    await mockPlatformLoginAndSchools(page, { scope: "platform_2fa_pending" });
    await page.goto("/platform/login");
    await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
    await page.getByLabel("Password").fill("PermPass123!@#");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/platform/2fa");
    await page.getByLabel("Authenticator or recovery code").fill("123456");
    await page.getByRole("button", { name: "Verify & enter console" }).click();
    await page.waitForURL("**/platform/schools");

    await page.getByRole("button", { name: "Provision school" }).click();
    await page.getByLabel("School name").fill("Draft Survive Academy");
    await page.getByLabel("School slug").fill("draft-survive");

    // Simulate 401 expiry during refetch -> redirects to /platform/login without reload
    await page.unroute("**/api/v1/platform/**");
    await mockPlatformLoginAndSchools(page, {
      scope: "platform_2fa_pending",
      schoolsStatus: 401,
      schoolsErrorCode: "UNAUTHORIZED",
    });
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByLabel("Search active schools").fill("draft");
    await page.waitForURL("**/platform/login");

    // Re-authenticate in the same tab without reload
    await page.unroute("**/api/v1/platform/**");
    await mockPlatformLoginAndSchools(page, { scope: "platform_2fa_pending" });
    await page.getByLabel("Administrator email").fill("ops@progresseye.internal");
    await page.getByLabel("Password").fill("PermPass123!@#");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/platform/2fa");
    await page.getByLabel("Authenticator or recovery code").fill("123456");
    await page.getByRole("button", { name: "Verify & enter console" }).click();
    await page.waitForURL("**/platform/schools");

    await page.getByRole("button", { name: "Provision school" }).click();
    await expect(page.getByLabel("School name")).toHaveValue("Draft Survive Academy");
    await expect(page.getByLabel("School slug")).toHaveValue("draft-survive");

    // Full reload clears in-memory session and draft
    await page.reload();
    await page.waitForURL("**/platform/login");
  });
});
