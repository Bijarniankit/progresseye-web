import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  extractHostTenantSlug,
  normalizeAndValidateSlug,
  resolveTenantSlug,
  TENANT_SLUG_COOKIE,
  TENANT_SLUG_HEADER,
} from "@/lib/auth/tenant-slug";
import proxy, { config as proxyConfig } from "@/proxy";

describe("tenant-slug & proxy.ts", () => {
  it("resolves slug in exact priority order: Host label -> pe_last_school_slug cookie -> form field", () => {
    expect(
      resolveTenantSlug({
        host: "greenwood.progresseye.com",
        cookieSlug: "oakridge",
        formSlug: "riverside",
      }),
    ).toBe("greenwood");

    expect(
      resolveTenantSlug({
        host: "app.progresseye.com",
        cookieSlug: "oakridge",
        formSlug: "riverside",
      }),
    ).toBe("oakridge");

    expect(
      resolveTenantSlug({
        host: "localhost:3000",
        cookieSlug: undefined,
        formSlug: "riverside",
      }),
    ).toBe("riverside");
  });

  it("yields null for localhost, IP addresses, and reserved hosts", () => {
    expect(extractHostTenantSlug("localhost")).toBeNull();
    expect(extractHostTenantSlug("localhost:3000")).toBeNull();
    expect(extractHostTenantSlug("greenwood.localhost:3000")).toBeNull();
    expect(extractHostTenantSlug("127.0.0.1:3000")).toBeNull();
    expect(extractHostTenantSlug("progresseye.com")).toBeNull();
    expect(extractHostTenantSlug("www.progresseye.com")).toBeNull();
    expect(extractHostTenantSlug("app.progresseye.com")).toBeNull();
    expect(extractHostTenantSlug("api.progresseye.com")).toBeNull();
    expect(extractHostTenantSlug("admin.progresseye.com")).toBeNull();
    expect(extractHostTenantSlug("platform.progresseye.com")).toBeNull();
    expect(extractHostTenantSlug("greenwood.progresseye.com")).toBe("greenwood");
  });

  it("rejects invalid or reserved slugs", () => {
    expect(normalizeAndValidateSlug("system-platform")).toBeNull();
    expect(normalizeAndValidateSlug("ab")).toBeNull();
    expect(normalizeAndValidateSlug("bad_slug!")).toBeNull();
    expect(normalizeAndValidateSlug("  GreenWood-High  ")).toBe("greenwood-high");
  });

  it("proxy.ts strips spoofed client x-tenant-slug and never redirects", () => {
    const req = new NextRequest("http://localhost:3000/login", {
      headers: {
        host: "localhost:3000",
        [TENANT_SLUG_HEADER]: "spoofed-tenant",
      },
    });

    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-request-x-tenant-slug")).toBeNull();
  });

  it("proxy.ts sets validated x-tenant-slug from pe_last_school_slug cookie when Host has no slug", () => {
    const req = new NextRequest("http://localhost:3000/login", {
      headers: {
        host: "localhost:3000",
        [TENANT_SLUG_HEADER]: "spoofed-tenant",
        cookie: `${TENANT_SLUG_COOKIE}=greenwood`,
      },
    });

    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-request-x-tenant-slug")).toBe("greenwood");
  });

  it("proxy.ts strips spoofed x-tenant-slug and never resolves host/cookie slug on /platform/* routes", () => {
    for (const pathname of ["/platform", "/platform/login", "/platform/schools"]) {
      const req = new NextRequest(`http://greenwood.progresseye.com${pathname}`, {
        headers: {
          host: "greenwood.progresseye.com",
          [TENANT_SLUG_HEADER]: "spoofed-tenant",
          cookie: `${TENANT_SLUG_COOKIE}=oakridge`,
        },
      });
      const res = proxy(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-request-x-tenant-slug")).toBeNull();
    }
  });

  it("proxy matcher excludes /api/*, _next/*, and static assets", () => {
    const pattern = new RegExp(`^${proxyConfig.matcher[0]}$`);
    expect(pattern.test("/login")).toBe(true);
    expect(pattern.test("/api/v1/auth/login")).toBe(false);
    expect(pattern.test("/_next/static/chunk.js")).toBe(false);
    expect(pattern.test("/favicon.ico")).toBe(false);
    expect(pattern.test("/logo.png")).toBe(false);
  });
});
