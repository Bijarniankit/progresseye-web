import { describe, expect, it } from "vitest";
import nextConfigFn from "../../next.config";

describe("next.config.ts security headers", () => {
  it("defines comprehensive security headers including CSP Report-Only and short HSTS", async () => {
    const config = await nextConfigFn();
    expect(config.headers).toBeDefined();

    const headersList = await config.headers?.();
    expect(headersList).toBeDefined();
    expect(headersList?.length).toBeGreaterThan(0);

    const rootHeaders = headersList?.find((h) => h.source === "/:path*");
    expect(rootHeaders).toBeDefined();

    const headerMap = new Map(rootHeaders?.headers.map((h) => [h.key, h.value]));

    // CSP Report-Only (no report-uri endpoint, no external Google Fonts CDN)
    expect(headerMap.has("Content-Security-Policy-Report-Only")).toBe(true);
    const csp = headerMap.get("Content-Security-Policy-Report-Only");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-src https://challenges.cloudflare.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("img-src 'self' data:");
    expect(csp).not.toContain("img-src 'self' data: https:");
    expect(csp).not.toContain("fonts.googleapis.com");
    expect(csp).not.toContain("fonts.gstatic.com");
    expect(csp).not.toContain("report-uri");
    expect(csp).not.toContain("report-to");

    // Strict-Transport-Security: short max-age 86400 on staging, no preload, no includeSubDomains
    expect(headerMap.get("Strict-Transport-Security")).toBe("max-age=86400");
    expect(headerMap.get("Strict-Transport-Security")).not.toContain("preload");
    expect(headerMap.get("Strict-Transport-Security")).not.toContain("includeSubDomains");

    // Standard defense headers
    expect(headerMap.get("X-Frame-Options")).toBe("DENY");
    expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headerMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerMap.get("Permissions-Policy")).toContain("camera=()");
  });

  it("configures Strict-Transport-Security initial ramp max-age=300 in production without preload or includeSubDomains", async () => {
    const prevEnv = process.env.NEXT_PUBLIC_APP_ENV;
    process.env.NEXT_PUBLIC_APP_ENV = "production";
    try {
      const config = await nextConfigFn();
      const headersList = await config.headers?.();
      const rootHeaders = headersList?.find((h) => h.source === "/:path*");
      const headerMap = new Map(rootHeaders?.headers.map((h) => [h.key, h.value]));

      expect(headerMap.get("Strict-Transport-Security")).toBe("max-age=300");
      expect(headerMap.get("Strict-Transport-Security")).not.toContain("preload");
      expect(headerMap.get("Strict-Transport-Security")).not.toContain("includeSubDomains");
    } finally {
      process.env.NEXT_PUBLIC_APP_ENV = prevEnv;
    }
  });

  it("honors HSTS_MAX_AGE_SECONDS environment override when set", async () => {
    const prevEnv = process.env.HSTS_MAX_AGE_SECONDS;
    process.env.HSTS_MAX_AGE_SECONDS = "604800";
    try {
      const config = await nextConfigFn();
      const headersList = await config.headers?.();
      const rootHeaders = headersList?.find((h) => h.source === "/:path*");
      const headerMap = new Map(rootHeaders?.headers.map((h) => [h.key, h.value]));

      expect(headerMap.get("Strict-Transport-Security")).toBe("max-age=604800");
    } finally {
      if (prevEnv !== undefined) {
        process.env.HSTS_MAX_AGE_SECONDS = prevEnv;
      } else {
        delete process.env.HSTS_MAX_AGE_SECONDS;
      }
    }
  });

  it("honors HSTS_INCLUDE_SUBDOMAINS and HSTS_PRELOAD environment flags separately", async () => {
    const prevSub = process.env.HSTS_INCLUDE_SUBDOMAINS;
    const prevPre = process.env.HSTS_PRELOAD;
    process.env.HSTS_INCLUDE_SUBDOMAINS = "true";
    process.env.HSTS_PRELOAD = "true";
    try {
      const config = await nextConfigFn();
      const headersList = await config.headers?.();
      const rootHeaders = headersList?.find((h) => h.source === "/:path*");
      const headerMap = new Map(rootHeaders?.headers.map((h) => [h.key, h.value]));

      expect(headerMap.get("Strict-Transport-Security")).toBe(
        "max-age=86400; includeSubDomains; preload",
      );
    } finally {
      if (prevSub !== undefined) {
        process.env.HSTS_INCLUDE_SUBDOMAINS = prevSub;
      } else {
        delete process.env.HSTS_INCLUDE_SUBDOMAINS;
      }
      if (prevPre !== undefined) {
        process.env.HSTS_PRELOAD = prevPre;
      } else {
        delete process.env.HSTS_PRELOAD;
      }
    }
  });

  it("sets Cache-Control: no-store on /platform* and Referrer-Policy: no-referrer on platform token/auth routes", async () => {
    const config = await nextConfigFn();
    const headersList = await config.headers?.();
    expect(headersList).toBeDefined();

    for (const source of ["/platform", "/platform/:path*"]) {
      const rule = headersList?.find((h) => h.source === source);
      expect(rule, `Missing Cache-Control header rule for ${source}`).toBeDefined();
      expect(rule?.headers.find((h) => h.key === "Cache-Control")?.value).toBe("no-store");
    }

    for (const source of ["/platform/first-login", "/platform/2fa"]) {
      const rule = headersList?.find((h) => h.source === source);
      expect(rule, `Missing Referrer-Policy header rule for ${source}`).toBeDefined();
      expect(rule?.headers.find((h) => h.key === "Referrer-Policy")?.value).toBe("no-referrer");
    }
  });
});
