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

const ROLES_VIEWPORTS = [
  { name: "360", width: 360, height: 800 },
  { name: "1280", width: 1280, height: 800 },
] as const;

const ROLES_VISUAL_STATES = [
  "roles-default",
  "roles-escalation",
  "roles-stale-conflict",
  "roles-empty-confirm",
  "roles-users",
  "roles-no-user-read",
] as const;

test.describe("Phase 14c /roles — Visual Baselines", () => {
  for (const state of ROLES_VISUAL_STATES) {
    for (const vp of ROLES_VIEWPORTS) {
      for (const theme of ["light", "dark"] as const) {
        test(`${state} ${vp.name}px ${theme}`, async ({ page }) => {
          const isNoUserRead = state === "roles-no-user-read";
          const isEscalation = state === "roles-escalation";
          const isConflict = state === "roles-stale-conflict";

          const effectivePermissions = isNoUserRead
            ? ["identity.role.read"]
            : isEscalation
              ? [
                  "identity.role.read",
                  "identity.role.update",
                  "identity.role.delete",
                  "identity.role.create",
                  "identity.role.assign",
                  "identity.user.read",
                  "identity.user.update",
                  "tenancy.invite.create",
                ]
              : [
                  "identity.role.read",
                  "identity.role.create",
                  "identity.role.update",
                  "identity.role.delete",
                  "identity.role.assign",
                  "identity.user.read",
                  "identity.user.update",
                  "tenancy.invite.create",
                  "finance.invoice.read",
                ];

          await page.addInitScript(() => {
            document.cookie = "pe_last_school_slug=heritage-academy; Path=/";
          });

          await page.route("**/api/v1/**", async (route) => {
            const req = route.request();
            const url = req.url();
            const method = req.method();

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
                  id: "u-actor",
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
                  permissions: effectivePermissions,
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
            if (url.includes("/identity/permissions")) {
              return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify([
                  { code: "identity.role.read", module: "identity", description: "Read roles" },
                  {
                    code: "identity.role.update",
                    module: "identity",
                    description: "Update custom roles",
                  },
                  {
                    code: "finance.invoice.read",
                    module: "finance",
                    description: "View fee invoices",
                  },
                  {
                    code: "finance.payment.pay",
                    module: "finance",
                    description: "Parent online fee payment",
                  },
                ]),
              });
            }
            if (url.match(/\/identity\/roles\/[^/?]+$/) && method === "PUT") {
              if (isEscalation) {
                return route.fulfill({
                  status: 403,
                  contentType: "application/problem+json",
                  body: JSON.stringify({
                    type: "/errors/PRIVILEGE_ESCALATION_PREVENTED",
                    title: "Forbidden",
                    status: 403,
                    detail: "Privilege escalation prevented",
                    code: "PRIVILEGE_ESCALATION_PREVENTED",
                    blockedPermissions: ["finance.invoice.read"],
                    timestamp: "2026-12-18T00:00:00.000Z",
                  }),
                });
              }
              if (isConflict) {
                return route.fulfill({
                  status: 409,
                  contentType: "application/problem+json",
                  body: JSON.stringify({
                    type: "/errors/CONFLICT",
                    title: "Conflict",
                    status: 409,
                    detail: "Role updated by another administrator",
                    code: "CONFLICT",
                    timestamp: "2026-12-18T00:00:00.000Z",
                  }),
                });
              }
            }
            if (url.match(/\/identity\/roles\/[^/?]+$/) && method === "GET") {
              return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                  id: "11111111-1111-4111-8111-111111111103",
                  name: "Fee Coordinator",
                  slug: "fee-coordinator",
                  description: "Handles student fees",
                  isSystem: false,
                  permissions:
                    state === "roles-empty-confirm"
                      ? ["finance.invoice.read"]
                      : ["identity.role.read", "finance.invoice.read"],
                  requires2Fa: false,
                  createdAt: "2026-12-01T10:00:00.000Z",
                  updatedAt: "2026-12-17T08:00:00.000Z",
                }),
              });
            }
            if (url.includes("/identity/roles") && method === "GET") {
              return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify([
                  {
                    id: "11111111-1111-4111-8111-111111111101",
                    name: "Principal",
                    slug: "principal",
                    description: "Full admin",
                    isSystem: true,
                    permissionsCount: 38,
                    usersCount: 1,
                    requires2Fa: true,
                    createdAt: "2026-11-10T09:00:00.000Z",
                    updatedAt: "2026-12-10T09:00:00.000Z",
                  },
                  {
                    id: "11111111-1111-4111-8111-111111111103",
                    name: "Fee Coordinator",
                    slug: "fee-coordinator",
                    description: "Handles student fees",
                    isSystem: false,
                    permissionsCount: 2,
                    usersCount: 3,
                    requires2Fa: false,
                    createdAt: "2026-12-01T10:00:00.000Z",
                    updatedAt: "2026-12-17T08:00:00.000Z",
                  },
                ]),
              });
            }
            if (url.includes("/identity/users")) {
              return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                  items: [
                    {
                      id: "u-actor",
                      firstName: "Pat",
                      lastName: "Principal",
                      email: "principal@heritage.edu",
                      isActive: true,
                      isTwoFactorEnabled: true,
                      roleSlugs: ["principal"],
                      createdAt: "2026-12-01T00:00:00.000Z",
                    },
                    {
                      id: "u-staff",
                      firstName: "Rohan",
                      lastName: "Kulkarni",
                      email: "rohan@heritage.edu",
                      isActive: true,
                      isTwoFactorEnabled: true,
                      roleSlugs: ["fee-coordinator"],
                      createdAt: "2026-12-02T00:00:00.000Z",
                    },
                    {
                      id: "u-inactive",
                      firstName: "Neha",
                      lastName: "Former",
                      email: "neha@heritage.edu",
                      isActive: false,
                      isTwoFactorEnabled: false,
                      roleSlugs: ["fee-coordinator"],
                      createdAt: "2026-12-03T00:00:00.000Z",
                    },
                  ],
                  total: 3,
                  page: 1,
                  limit: 20,
                }),
              });
            }
            return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
          });

          await page.setViewportSize({ width: vp.width, height: vp.height });
          const targetUrl =
            state === "roles-users" || state === "roles-no-user-read"
              ? "/roles?tab=users"
              : "/roles?role=11111111-1111-4111-8111-111111111103";
          await page.goto(targetUrl, { waitUntil: "networkidle" });

          if (state === "roles-users") {
            await page.getByRole("heading", { name: "School user directory" }).waitFor();
          } else if (state === "roles-no-user-read") {
            await page.getByRole("heading", { name: "User directory unavailable" }).waitFor();
          } else {
            await page.getByRole("heading", { name: "Permission matrix", exact: true }).waitFor();
          }

          if (state === "roles-escalation") {
            await page.locator("#role-name-input").fill("Fee Coordinator Escalated");
            await page.getByRole("button", { name: "Save changes" }).click();
            await page.getByRole("button", { name: "Remove blocked permissions" }).waitFor();
          } else if (state === "roles-stale-conflict") {
            await page.locator("#role-name-input").fill("Fee Coordinator Stale");
            await page.getByRole("button", { name: "Save changes" }).click();
            await page.getByRole("button", { name: "Reload latest role" }).waitFor();
          } else if (state === "roles-empty-confirm") {
            await page.getByRole("checkbox", { name: /finance\.invoice\.read/i }).click();
            await page.getByRole("button", { name: "Save changes" }).click();
            await page.getByText("Save role with zero permissions?").waitFor();
          }

          await page.evaluate((th) => {
            document.documentElement.classList.remove("light", "dark");
            document.documentElement.classList.add(th);
          }, theme);
          await page.waitForTimeout(250);

          await expect(page).toHaveScreenshot(`${state}-${vp.name}-${theme}.png`, {
            fullPage: true,
          });
        });
      }
    }
  }
});
