import { expect, test } from "@playwright/test";

const TOKEN_BEARING_ROUTES = [
  "/reset-password",
  "/verify-email",
  "/join-school",
  "/platform/first-login",
  "/platform/2fa",
] as const;
const APP_ROUTES = [
  "/dashboard",
  "/academic/years",
  "/academic/classes",
  "/academic/subjects",
  "/people/staff",
  "/people/students",
  "/people/parent-requests",
  "/people/link-child",
  "/roles",
  "/settings/security",
  "/platform/login",
  "/platform/schools",
] as const;
const PEOPLE_ROUTES = [
  "/people/staff",
  "/people/students",
  "/people/students/11111111-1111-4111-8111-111111111001",
  "/people/parent-requests",
  "/people/import",
  "/people/link-child",
] as const;

test.describe("Phase 14a-2 Token-Bearing Routes — Security Headers & Robots", () => {
  for (const route of TOKEN_BEARING_ROUTES) {
    test(`${route} sets Referrer-Policy: no-referrer and noindex`, async ({ request }) => {
      const response = await request.get(route);
      expect(response.status()).toBe(200);
      expect(response.headers()["referrer-policy"]).toBe("no-referrer");

      const html = await response.text();
      expect(html).toContain("noindex");
    });
  }
});

test.describe("Phase 14b App Routes & Dev Guard — Headers & 404", () => {
  for (const route of APP_ROUTES) {
    test(`${route} sets Cache-Control: no-store and noindex without leaking user data in SSR HTML`, async ({
      request,
    }) => {
      const response = await request.get(route);
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      const html = await response.text();
      expect(html).toContain("noindex");
      expect(html).not.toContain("principal@");
    });
  }

  test("/dev/shell returns 404 in production build", async ({ request }) => {
    const response = await request.get("/dev/shell");
    expect(response.status()).toBe(404);
  });

  test("/dev/roles returns 404 in production build", async ({ request }) => {
    const response = await request.get("/dev/roles");
    expect(response.status()).toBe(404);
  });

  test("/dev/platform returns 404 in production build", async ({ request }) => {
    const response = await request.get("/dev/platform");
    expect(response.status()).toBe(404);
  });

  for (const route of PEOPLE_ROUTES) {
    test(`${route} sets Referrer-Policy: no-referrer, Cache-Control: no-store, and noindex`, async ({
      request,
    }) => {
      const response = await request.get(route);
      expect(response.status()).toBe(200);
      expect(response.headers()["referrer-policy"]).toBe("no-referrer");
      expect(response.headers()["cache-control"]).toContain("no-store");
      const html = await response.text();
      expect(html).toContain("noindex");
    });
  }
});

test.describe("Proxy x-tenant-slug Stripping", () => {
  test("strips client-supplied x-tenant-slug header when no tenant cookie is present", async ({
    request,
  }) => {
    const response = await request.get("/login", {
      headers: {
        "x-tenant-slug": "spoofed-school",
      },
    });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("spoofed-school");
  });

  test("strips client-supplied x-tenant-slug header and uses pe_last_school_slug cookie instead", async ({
    request,
  }) => {
    const response = await request.get("/login", {
      headers: {
        "x-tenant-slug": "spoofed-school",
        cookie: "pe_last_school_slug=real-school",
      },
    });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("spoofed-school");
    expect(html).toContain('value="real-school"');
  });

  test("ignores spoofed x-tenant-slug and pe_last_school_slug cookie on /platform/login and /platform/schools", async ({
    request,
  }) => {
    for (const route of ["/platform/login", "/platform/schools"]) {
      const response = await request.get(route, {
        headers: {
          "x-tenant-slug": "spoofed-school",
          cookie: "pe_last_school_slug=real-school",
        },
      });
      expect(response.status()).toBe(200);
      const html = await response.text();
      expect(html).not.toContain("spoofed-school");
      expect(html).not.toContain("real-school");
    }
  });
});
