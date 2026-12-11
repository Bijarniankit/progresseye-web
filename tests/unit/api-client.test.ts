import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiProblemError,
  configureApiAuthHooks,
  customFetchInstance,
  setInMemoryAccessToken,
  shouldAttemptRefreshOn401,
} from "@/lib/api/client";

describe("api client", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setInMemoryAccessToken(null);
    configureApiAuthHooks({ onRefresh: null, onSessionLoss: null });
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

  it("excludes /auth/login from 401 refresh retry", () => {
    expect(shouldAttemptRefreshOn401("/api/v1/auth/login")).toBe(false);
    expect(shouldAttemptRefreshOn401("/api/v1/identity/features/enabled")).toBe(true);
  });

  it("excludes /auth/refresh from 401 refresh retry", () => {
    expect(shouldAttemptRefreshOn401("/api/v1/auth/refresh")).toBe(false);
  });

  it("excludes /auth/2fa/setup, /enable, /verify, and /recovery from 401 refresh retry", () => {
    expect(shouldAttemptRefreshOn401("/api/v1/auth/2fa/setup")).toBe(false);
    expect(shouldAttemptRefreshOn401("/api/v1/auth/2fa/enable")).toBe(false);
    expect(shouldAttemptRefreshOn401("/api/v1/auth/2fa/verify")).toBe(false);
    expect(shouldAttemptRefreshOn401("/api/v1/auth/2fa/recovery")).toBe(false);
  });

  it("refreshes and retries on 401 for /auth/2fa/disable and /auth/2fa/recovery/regenerate", async () => {
    expect(shouldAttemptRefreshOn401("/api/v1/auth/2fa/disable")).toBe(true);
    expect(shouldAttemptRefreshOn401("/api/v1/auth/2fa/recovery/regenerate")).toBe(true);

    setInMemoryAccessToken("expired-token");
    const onRefresh = vi.fn().mockResolvedValue({ kind: "success", accessToken: "fresh-token" });
    configureApiAuthHooks({ onRefresh, onSessionLoss: vi.fn() });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ recoveryCodes: ["A-1"] }), { status: 200 }),
      );

    const res = await customFetchInstance<{ recoveryCodes: string[] }>({
      url: "/api/v1/auth/2fa/recovery/regenerate",
      method: "POST",
      data: {},
    });
    expect(res.recoveryCodes).toEqual(["A-1"]);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("excludes all /platform/* routes from 401 refresh retry", () => {
    expect(shouldAttemptRefreshOn401("/api/v1/platform/auth/login")).toBe(false);
    expect(shouldAttemptRefreshOn401("/api/v1/platform/schools")).toBe(false);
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
