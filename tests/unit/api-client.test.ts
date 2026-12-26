import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiProblemError,
  classifyApiEndpoint,
  configureApiAuthHooks,
  configurePlatformAuthHooks,
  customFetchInstance,
  getInMemoryPlatformToken,
  setInMemoryAccessToken,
  setInMemoryPlatformToken,
} from "@/lib/api/client";

describe("api client", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setInMemoryAccessToken(null);
    setInMemoryPlatformToken(null);
    configureApiAuthHooks({ onRefresh: null, onSessionLoss: null });
    configurePlatformAuthHooks({ onPlatformSessionLoss: null });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("attaches in-memory Bearer token and retries once after 401 refresh", async () => {
    setInMemoryAccessToken("expired-token");
    const onRefresh = vi.fn().mockResolvedValue({ kind: "success", accessToken: "fresh-token" });
    const onSessionLoss = vi.fn();
    configureApiAuthHooks({ onRefresh, onSessionLoss });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    global.fetch = fetchMock;

    const result = await customFetchInstance<{ ok: boolean }>({
      url: "/api/v1/identity/features/enabled",
      method: "GET",
    });

    expect(result).toEqual({ ok: true });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onSessionLoss).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(secondHeaders.Authorization).toBe("Bearer fresh-token");
  });

  it("calls onSessionLoss when 401 retry refresh returns session_lost, and does NOT call onSessionLoss on transient_failure", async () => {
    setInMemoryAccessToken("expired-token");
    const onSessionLoss = vi.fn();
    configureApiAuthHooks({
      onRefresh: vi.fn().mockResolvedValue({
        kind: "transient_failure",
        error: new ApiProblemError(503, { code: "SERVICE_UNAVAILABLE", detail: "Upstream down" }),
      }),
      onSessionLoss,
    });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      );

    await expect(
      customFetchInstance({ url: "/api/v1/identity/features/enabled", method: "GET" }),
    ).rejects.toMatchObject({ status: 503 });
    expect(onSessionLoss).not.toHaveBeenCalled();

    configureApiAuthHooks({
      onRefresh: vi.fn().mockResolvedValue({ kind: "session_lost" }),
      onSessionLoss,
    });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      );

    await expect(
      customFetchInstance({ url: "/api/v1/identity/features/enabled", method: "GET" }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onSessionLoss).toHaveBeenCalledTimes(1);
  });

  it("triggers session loss on 401 from /auth/refresh, but NOT on 403 CSRF from /auth/refresh or /auth/logout", async () => {
    const onSessionLoss = vi.fn();
    configureApiAuthHooks({ onRefresh: null, onSessionLoss });

    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "FORBIDDEN", detail: "CSRF mismatch" }), {
        status: 403,
      }),
    );

    await expect(
      customFetchInstance({ url: "/api/v1/auth/refresh", method: "POST", data: {} }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onSessionLoss).not.toHaveBeenCalled();

    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "UNAUTHORIZED", detail: "Expired" }), {
        status: 401,
      }),
    );

    await expect(
      customFetchInstance({ url: "/api/v1/auth/refresh", method: "POST", data: {} }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onSessionLoss).toHaveBeenCalledTimes(1);
  });

  it("classifies every operation in openapi/openapi.json", () => {
    const specPath = path.resolve(process.cwd(), "openapi/openapi.json");
    const spec = JSON.parse(fs.readFileSync(specPath, "utf8")) as {
      paths: Record<string, Record<string, { security?: unknown[] }>>;
    };

    let operationCount = 0;
    for (const [routePath, methods] of Object.entries(spec.paths)) {
      for (const [method, op] of Object.entries(methods)) {
        operationCount += 1;
        const samplePath = routePath.replace(/\{[^}]+\}/g, "sample-id-1");
        const kind = classifyApiEndpoint(samplePath, method);
        expect(
          kind,
          `Unclassified OpenAPI operation: ${method.toUpperCase()} ${routePath}`,
        ).not.toBe("unknown");
        const hasBearerSecurity = Array.isArray(op.security) && op.security.length > 0;
        if (routePath.startsWith("/api/v1/platform/")) {
          expect(kind).toBe(hasBearerSecurity ? "platform_bearer" : "platform_public");
        } else {
          expect(kind).toBe(hasBearerSecurity ? "tenant_bearer" : "public");
        }
      }
    }
    expect(operationCount).toBe(144);
    expect(classifyApiEndpoint("/api/v1/academic/years", "GET")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/people/students", "GET")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/imports/jobs", "GET")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/imports/jobs/123/commit", "POST")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/timetable/periods", "GET")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/attendance/records/bulk", "POST")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/attendance/devices/punch", "POST")).toBe("public");
    expect(classifyApiEndpoint("/api/v1/people/staff", "GET")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/people/parent-requests", "POST")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/people/students/stu-1/photo-url", "GET")).toBe(
      "tenant_bearer",
    );
    expect(classifyApiEndpoint("/api/v1/identity/users", "GET")).toBe("tenant_bearer");
    expect(classifyApiEndpoint("/api/v1/platform/auth/first-login-password", "POST")).toBe(
      "platform_public",
    );
  });

  it("never attaches tenant access token or refreshes on 401 for public and pending-token endpoints even when a tenant session exists", async () => {
    setInMemoryAccessToken("active-tenant-jwt");
    setInMemoryPlatformToken("active-platform-jwt");
    const onRefresh = vi.fn().mockResolvedValue({ kind: "success", accessToken: "fresh-token" });
    const onSessionLoss = vi.fn();
    configureApiAuthHooks({ onRefresh, onSessionLoss });

    const nonTenantBearerEndpoints: Array<{ url: string; method: string }> = [
      { url: "/api/v1/auth/login", method: "POST" },
      { url: "/api/v1/auth/logout", method: "POST" },
      { url: "/api/v1/auth/forgot-password", method: "POST" },
      { url: "/api/v1/auth/reset-password", method: "POST" },
      { url: "/api/v1/auth/verify-email", method: "POST" },
      { url: "/api/v1/auth/verify-email/resend", method: "POST" },
      { url: "/api/v1/auth/password-strength", method: "POST" },
      { url: "/api/v1/auth/invites/join", method: "POST" },
      { url: "/api/v1/auth/first-login-password", method: "POST" },
      { url: "/api/v1/auth/2fa/verify", method: "POST" },
      { url: "/api/v1/auth/2fa/recovery", method: "POST" },
      { url: "/api/v1/platform/auth/login", method: "POST" },
      { url: "/api/v1/platform/auth/first-login-password", method: "POST" },
      { url: "/api/v1/platform/auth/2fa/setup", method: "POST" },
      { url: "/api/v1/platform/auth/2fa/enable", method: "POST" },
      { url: "/api/v1/platform/auth/2fa/verify", method: "POST" },
    ];

    for (const ep of nonTenantBearerEndpoints) {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
        );
      global.fetch = fetchMock;

      await expect(
        customFetchInstance({ url: ep.url, method: ep.method, data: {} }),
      ).rejects.toBeInstanceOf(ApiProblemError);

      const sentHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
      expect(sentHeaders.Authorization).toBeUndefined();
      expect(sentHeaders.authorization).toBeUndefined();
    }

    // Explicit Authorization header on pending-token setup/enable also never triggers refresh
    for (const url of ["/api/v1/auth/2fa/setup", "/api/v1/auth/2fa/enable"]) {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
        );
      global.fetch = fetchMock;

      await expect(
        customFetchInstance({
          url,
          method: "POST",
          headers: { Authorization: "Bearer pending-setup-jwt" },
          data: {},
        }),
      ).rejects.toBeInstanceOf(ApiProblemError);
      const sentHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
      expect(sentHeaders.Authorization).toBe("Bearer pending-setup-jwt");
    }

    expect(onRefresh).not.toHaveBeenCalled();
    expect(onSessionLoss).not.toHaveBeenCalled();
  });

  it("uses separate in-memory platform token for platform_bearer routes and never attaches tenant token or triggers tenant refresh", async () => {
    setInMemoryAccessToken("tenant-jwt");
    setInMemoryPlatformToken("platform-jwt");
    const onRefresh = vi.fn().mockResolvedValue({ kind: "success", accessToken: "fresh-tenant" });
    const onSessionLoss = vi.fn();
    configureApiAuthHooks({ onRefresh, onSessionLoss });

    expect(getInMemoryPlatformToken()).toBe("platform-jwt");

    const fetchOk = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    global.fetch = fetchOk;
    await customFetchInstance({ url: "/api/v1/platform/schools", method: "GET" });
    const okHeaders = fetchOk.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(okHeaders.Authorization).toBe("Bearer platform-jwt");

    // 401 on platform route never triggers tenant refresh or tenant session loss
    const fetch401 = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      );
    global.fetch = fetch401;
    await expect(
      customFetchInstance({ url: "/api/v1/platform/schools", method: "POST", data: {} }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(onSessionLoss).not.toHaveBeenCalled();

    // Without platform token, tenant token is never leaked to platform_bearer routes
    setInMemoryPlatformToken(null);
    const fetchNoPlatform = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      );
    global.fetch = fetchNoPlatform;
    await expect(
      customFetchInstance({ url: "/api/v1/platform/schools", method: "GET" }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    const leakedHeaders = fetchNoPlatform.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(leakedHeaders.Authorization).toBeUndefined();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("isolates tenant and platform session loss handlers when both sessions coexist", async () => {
    const onRefresh = vi.fn().mockResolvedValue({ kind: "session_lost" });
    const onTenantSessionLoss = vi.fn();
    const onPlatformSessionLoss = vi.fn();
    configureApiAuthHooks({ onRefresh, onSessionLoss: onTenantSessionLoss });
    configurePlatformAuthHooks({ onPlatformSessionLoss });

    setInMemoryAccessToken("tenant-jwt");
    setInMemoryPlatformToken("platform-jwt");

    // 1. PoliciesGuard 403 FORBIDDEN_INSUFFICIENT_PERMISSIONS on platform route keeps BOTH sessions alive
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "FORBIDDEN_INSUFFICIENT_PERMISSIONS" }), {
        status: 403,
      }),
    );
    await expect(
      customFetchInstance({ url: "/api/v1/platform/schools", method: "GET" }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onPlatformSessionLoss).not.toHaveBeenCalled();
    expect(onTenantSessionLoss).not.toHaveBeenCalled();
    expect(getInMemoryPlatformToken()).toBe("platform-jwt");

    // 2. PlatformGuard 401 UNAUTHORIZED (or 403 FORBIDDEN) clears ONLY platform token and invokes platform handler
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      );
    await expect(
      customFetchInstance({ url: "/api/v1/platform/schools", method: "GET" }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onPlatformSessionLoss).toHaveBeenCalledTimes(1);
    expect(onTenantSessionLoss).not.toHaveBeenCalled();
    expect(getInMemoryPlatformToken()).toBeNull();

    // Re-set platform token; PlatformGuard 403 FORBIDDEN also clears only platform token
    setInMemoryPlatformToken("platform-jwt-2");
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "FORBIDDEN" }), { status: 403 }));
    await expect(
      customFetchInstance({ url: "/api/v1/platform/schools", method: "POST", data: {} }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onPlatformSessionLoss).toHaveBeenCalledTimes(2);
    expect(onTenantSessionLoss).not.toHaveBeenCalled();
    expect(getInMemoryPlatformToken()).toBeNull();

    // 3. Tenant session loss (/auth/refresh 401 -> session_lost) leaves an active platform token intact
    setInMemoryPlatformToken("platform-jwt-coexist");
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      );
    await expect(
      customFetchInstance({ url: "/api/v1/identity/features/enabled", method: "GET" }),
    ).rejects.toBeInstanceOf(ApiProblemError);
    expect(onTenantSessionLoss).toHaveBeenCalledTimes(1);
    expect(onPlatformSessionLoss).toHaveBeenCalledTimes(2);
    expect(getInMemoryPlatformToken()).toBe("platform-jwt-coexist");
  });

  it("refreshes and retries on 401 for /auth/2fa/disable and /auth/2fa/recovery/regenerate", async () => {
    setInMemoryAccessToken("expired-token");
    const onRefresh = vi.fn().mockResolvedValue({ kind: "success", accessToken: "fresh-token" });
    configureApiAuthHooks({ onRefresh, onSessionLoss: vi.fn() });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ recoveryCodes: ["A-1"] }), { status: 200 }),
      );

    await customFetchInstance({ url: "/api/v1/auth/2fa/disable", method: "POST", data: {} });
    const res = await customFetchInstance<{ recoveryCodes: string[] }>({
      url: "/api/v1/auth/2fa/recovery/regenerate",
      method: "POST",
      data: {},
    });
    expect(res.recoveryCodes).toEqual(["A-1"]);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it("omits Content-Type application/json on bodyless requests", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    global.fetch = fetchMock;

    await customFetchInstance({ url: "/api/v1/auth/2fa/setup", method: "POST" });
    const sentHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(sentHeaders["Content-Type"]).toBeUndefined();
  });
});
