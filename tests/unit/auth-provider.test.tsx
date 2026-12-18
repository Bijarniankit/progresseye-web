import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getInMemoryAccessToken } from "@/lib/api/client";
import { AuthProvider, normalizeLoginOutcome, useAuth } from "@/lib/auth/auth-context";
import { coordinatedRefresh, resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

function AuthStatusProbe({ onContext }: { onContext?: (ctx: ReturnType<typeof useAuth>) => void }) {
  const ctx = useAuth();
  React.useEffect(() => {
    onContext?.(ctx);
  }, [ctx, onContext]);
  return <div data-testid="auth-status">{ctx.status}</div>;
}

describe("AuthProvider & refresh-lock", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetRefreshLockStateForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    vi.restoreAllMocks();
  });

  it("issues exactly ONE POST /api/v1/auth/refresh when AuthProvider mounts inside <React.StrictMode>", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).includes("/api/v1/auth/refresh") && init?.method === "POST") {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });
    global.fetch = fetchMock;

    const { getByTestId } = render(
      <React.StrictMode>
        <AuthProvider autoRefresh>
          <AuthStatusProbe />
        </AuthProvider>
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(getByTestId("auth-status").textContent).toBe("unauthenticated");
    });

    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/v1/auth/refresh"),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it("normalizes LoginResponseDto into authenticated or pending states", () => {
    const baseUser = {
      id: "u-1",
      email: "teacher@greenwood.com",
      firstName: "Alice",
      lastName: "Smith",
      mustChangePassword: false,
      roles: ["teacher"],
    };

    expect(
      normalizeLoginOutcome({
        accessToken: "jwt-1",
        expiresIn: 900,
        user: baseUser,
      }).kind,
    ).toBe("authenticated");

    expect(
      normalizeLoginOutcome({
        requires2Fa: true,
        temporaryToken: "tmp-2fa",
        expiresIn: 300,
        user: baseUser,
      }).kind,
    ).toBe("2fa_pending");

    expect(
      normalizeLoginOutcome({
        mustChangePassword: true,
        temporaryToken: "tmp-pwd",
        expiresIn: 900,
        user: baseUser,
      }).kind,
    ).toBe("pwd_change_pending");

    expect(
      normalizeLoginOutcome({
        temporaryToken: "tmp-setup",
        expiresIn: 900,
        user: baseUser,
      }).kind,
    ).toBe("2fa_setup_pending");

    const setupJwt = `h.${btoa(JSON.stringify({ scope: "2fa_setup_pending" }))}.s`;
    expect(
      normalizeLoginOutcome({
        requires2Fa: true,
        temporaryToken: setupJwt,
        expiresIn: 900,
        user: baseUser,
      }).kind,
    ).toBe("2fa_setup_pending");
  });

  it("recovers cleanly when the first refreshing tab fails/closes mid-refresh without broadcasting", async () => {
    const performFail = vi.fn().mockRejectedValueOnce(new Error("Tab closed mid-refresh"));
    const performSuccess = vi.fn().mockResolvedValueOnce({
      kind: "success",
      result: {
        accessToken: "recovered-token",
        expiresIn: 900,
        receivedAt: Date.now(),
      },
    });

    await expect(coordinatedRefresh(performFail)).rejects.toThrow("Tab closed mid-refresh");
    const recovered = await coordinatedRefresh(performSuccess);

    expect(recovered.kind).toBe("success");
    if (recovered.kind === "success") {
      expect(recovered.result.accessToken).toBe("recovered-token");
    }
    expect(performSuccess).toHaveBeenCalledTimes(1);
  });

  it("negative control: without Web Locks and BroadcastChannel, two separate refresh cycles execute two refresh requests", async () => {
    const originalLocks = navigator.locks;
    const originalBc = globalThis.BroadcastChannel;

    // 1. Negative control: disable Web Locks & BroadcastChannel
    Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
    // @ts-expect-error test override
    globalThis.BroadcastChannel = undefined;

    const uncoordinatedPerform = vi
      .fn()
      .mockResolvedValueOnce({
        kind: "success",
        result: { accessToken: "t1", expiresIn: 900, receivedAt: Date.now() },
      })
      .mockResolvedValueOnce({
        kind: "success",
        result: { accessToken: "t2", expiresIn: 900, receivedAt: Date.now() },
      });

    const r1 = await coordinatedRefresh(uncoordinatedPerform);
    const r2 = await coordinatedRefresh(uncoordinatedPerform);
    expect(r1.kind === "success" && r1.result.accessToken).toBe("t1");
    expect(r2.kind === "success" && r2.result.accessToken).toBe("t2");
    expect(uncoordinatedPerform).toHaveBeenCalledTimes(2);

    Object.defineProperty(navigator, "locks", { value: originalLocks, configurable: true });
    globalThis.BroadcastChannel = originalBc;
  });

  it("clears session, QueryClient cache, and broadcasts session_loss on 401 from /auth/refresh", async () => {
    const originalLocks = navigator.locks;
    Object.defineProperty(navigator, "locks", {
      value: { request: (_name: string, cb: () => Promise<unknown>) => cb() },
      configurable: true,
    });
    const broadcastMessages: unknown[] = [];
    const peerChannel = new BroadcastChannel("pe_auth_refresh");
    peerChannel.onmessage = (event) => broadcastMessages.push(event.data);

    const queryClient = new QueryClient();
    queryClient.setQueryData(["me"], { id: "u-1" });

    let latestCtx: ReturnType<typeof useAuth> | null = null;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/refresh")) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "UNAUTHORIZED", detail: "Expired" }), {
            status: 401,
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    const { getByTestId } = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider autoRefresh={false}>
          <AuthStatusProbe onContext={(c) => (latestCtx = c)} />
        </AuthProvider>
      </QueryClientProvider>,
    );

    act(() => {
      latestCtx?.applyLoginResponse({
        accessToken: "jwt-active",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "t@school.edu",
          firstName: "Tara",
          lastName: "Teacher",
          mustChangePassword: false,
          roles: ["teacher"],
        },
      });
    });
    expect(getByTestId("auth-status").textContent).toBe("authenticated");

    await act(async () => {
      const res = await latestCtx?.refreshSession();
      expect(res?.kind).toBe("session_lost");
    });

    expect(getByTestId("auth-status").textContent).toBe("unauthenticated");
    expect(getInMemoryAccessToken()).toBeNull();
    expect(queryClient.getQueryData(["me"])).toBeUndefined();
    expect(broadcastMessages).toContainEqual({ type: "session_loss" });
    peerChannel.close();
    Object.defineProperty(navigator, "locks", { value: originalLocks, configurable: true });
  });

  it("keeps session, never broadcasts session_loss, and shows retryable error on 403, 429, 503, and network errors from /auth/refresh", async () => {
    const broadcastMessages: unknown[] = [];
    const peerChannel = new BroadcastChannel("pe_auth_refresh");
    peerChannel.onmessage = (event) => broadcastMessages.push(event.data);

    const queryClient = new QueryClient();
    let latestCtx: ReturnType<typeof useAuth> | null = null;

    const { getByTestId, getByRole } = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider autoRefresh={false}>
          <AuthStatusProbe onContext={(c) => (latestCtx = c)} />
        </AuthProvider>
      </QueryClientProvider>,
    );

    act(() => {
      latestCtx?.applyLoginResponse({
        accessToken: "jwt-keep",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "t@school.edu",
          firstName: "Tara",
          lastName: "Teacher",
          mustChangePassword: false,
          roles: ["teacher"],
        },
      });
    });

    const transientCases: Array<() => Promise<Response>> = [
      () => Promise.resolve(new Response(JSON.stringify({ code: "FORBIDDEN" }), { status: 403 })),
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }), { status: 429 }),
        ),
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ code: "SERVICE_UNAVAILABLE" }), { status: 503 }),
        ),
      () => Promise.reject(new TypeError("Failed to fetch")),
    ];

    for (const makeResponse of transientCases) {
      global.fetch = vi.fn().mockImplementation(() => makeResponse());
      await act(async () => {
        const res = await latestCtx?.refreshSession();
        expect(res?.kind).toBe("transient_failure");
      });
      expect(getByTestId("auth-status").textContent).toBe("authenticated");
      expect(getInMemoryAccessToken()).toBe("jwt-keep");
      expect(getByRole("alert").textContent).toContain("Could not refresh your session");
    }

    expect(broadcastMessages).toEqual([]);
    peerChannel.close();
  });

  it("clears TanStack QueryClient cache and broadcasts logout on logout()", async () => {
    const broadcastMessages: unknown[] = [];
    const peerChannel = new BroadcastChannel("pe_auth_refresh");
    peerChannel.onmessage = (event) => broadcastMessages.push(event.data);

    const queryClient = new QueryClient();
    queryClient.setQueryData(["me"], { id: "u-1" });
    let latestCtx: ReturnType<typeof useAuth> | null = null;

    global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const { getByTestId } = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider autoRefresh={false}>
          <AuthStatusProbe onContext={(c) => (latestCtx = c)} />
        </AuthProvider>
      </QueryClientProvider>,
    );

    act(() => {
      latestCtx?.applyLoginResponse({
        accessToken: "jwt-active",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "t@school.edu",
          firstName: "Tara",
          lastName: "Teacher",
          mustChangePassword: false,
          roles: ["teacher"],
        },
      });
    });

    await act(async () => {
      await latestCtx?.logout();
    });

    expect(getByTestId("auth-status").textContent).toBe("unauthenticated");
    expect(getInMemoryAccessToken()).toBeNull();
    expect(queryClient.getQueryData(["me"])).toBeUndefined();
    expect(broadcastMessages).toContainEqual({ type: "logout" });
    peerChannel.close();
  });

  it("normalizeLoginOutcome gives explicit scope precedence over boolean flags and falls back to flags only when no scope is present", () => {
    const makeJwt = (scope?: string) => {
      const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
      const payload = btoa(JSON.stringify(scope ? { sub: "u-1", scope } : { sub: "u-1" }));
      return `${header}.${payload}.sig`;
    };

    // Explicit scope overrides conflicting mustChangePassword / requires2Fa flags
    expect(
      normalizeLoginOutcome({
        temporaryToken: makeJwt("2fa_pending"),
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "u@school.edu",
          firstName: "A",
          lastName: "B",
          mustChangePassword: true,
          roles: ["teacher"],
        },
      }).kind,
    ).toBe("2fa_pending");

    expect(
      normalizeLoginOutcome({
        temporaryToken: makeJwt("2fa_setup_pending"),
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "u@school.edu",
          firstName: "A",
          lastName: "B",
          mustChangePassword: true,
          roles: ["principal"],
        },
      }).kind,
    ).toBe("2fa_setup_pending");

    expect(
      normalizeLoginOutcome({
        temporaryToken: makeJwt("platform_2fa_setup_pending"),
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "u@school.edu",
          firstName: "A",
          lastName: "B",
          mustChangePassword: true,
          roles: ["platform_admin"],
        },
      }).kind,
    ).toBe("2fa_setup_pending");

    expect(
      normalizeLoginOutcome({
        temporaryToken: makeJwt("pwd_change_pending"),
        expiresIn: 900,
        requires2Fa: true,
        user: {
          id: "u-1",
          email: "u@school.edu",
          firstName: "A",
          lastName: "B",
          mustChangePassword: false,
          roles: ["teacher"],
        },
      }).kind,
    ).toBe("pwd_change_pending");

    expect(
      normalizeLoginOutcome({
        temporaryToken: makeJwt("platform_2fa_pending"),
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "u@school.edu",
          firstName: "A",
          lastName: "B",
          mustChangePassword: true,
          roles: ["platform_admin"],
        },
      }).kind,
    ).toBe("2fa_pending");

    // No explicit scope: falls back to requires2Fa and mustChangePassword
    expect(
      normalizeLoginOutcome({
        temporaryToken: makeJwt(),
        expiresIn: 900,
        mustChangePassword: true,
        user: {
          id: "u-1",
          email: "u@school.edu",
          firstName: "A",
          lastName: "B",
          mustChangePassword: true,
          roles: ["teacher"],
        },
      }).kind,
    ).toBe("pwd_change_pending");

    expect(
      normalizeLoginOutcome({
        temporaryToken: makeJwt(),
        expiresIn: 900,
        requires2Fa: true,
        user: {
          id: "u-1",
          email: "u@school.edu",
          firstName: "A",
          lastName: "B",
          mustChangePassword: false,
          roles: ["teacher"],
        },
      }).kind,
    ).toBe("2fa_pending");
  });

  it("logoutAll() calls POST /auth/logout-all, clears in-memory token, clears QueryClient cache, and broadcasts logout", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/logout-all")) {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });
    global.fetch = fetchMock;

    const posted: unknown[] = [];
    const OriginalBC = globalThis.BroadcastChannel;
    class MockBroadcastChannel {
      name: string;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      constructor(name: string) {
        this.name = name;
      }
      postMessage(data: unknown) {
        posted.push(data);
      }
      close() {}
    }
    globalThis.BroadcastChannel = MockBroadcastChannel as unknown as typeof BroadcastChannel;

    try {
      const qc = new QueryClient();
      qc.setQueryData(["identity", "effective-permissions"], { permissions: ["x"] });
      let ctxRef: ReturnType<typeof useAuth> | null = null;

      render(
        <QueryClientProvider client={qc}>
          <AuthProvider autoRefresh={false}>
            <AuthStatusProbe
              onContext={(c) => {
                ctxRef = c;
              }}
            />
          </AuthProvider>
        </QueryClientProvider>,
      );

      await waitFor(() => expect(ctxRef).not.toBeNull());
      if (!ctxRef) throw new Error("Expected auth context");
      const authCtx = ctxRef as ReturnType<typeof useAuth>;

      act(() => {
        authCtx.applyLoginResponse(
          {
            accessToken: "jwt-logout-all",
            expiresIn: 900,
            user: {
              id: "u-1",
              email: "u@school.edu",
              firstName: "A",
              lastName: "B",
              mustChangePassword: false,
              roles: ["teacher"],
            },
          },
          "heritage-academy",
        );
      });
      expect(getInMemoryAccessToken()).toBe("jwt-logout-all");

      await act(async () => {
        await authCtx.logoutAll();
      });

      expect(
        fetchMock.mock.calls.some(
          ([u, init]) =>
            String(u).includes("/api/v1/auth/logout-all") &&
            (init as RequestInit)?.method === "POST",
        ),
      ).toBe(true);
      expect(getInMemoryAccessToken()).toBeNull();
      expect(qc.getQueryData(["identity", "effective-permissions"])).toBeUndefined();
      expect(posted).toContainEqual({ type: "logout" });
    } finally {
      globalThis.BroadcastChannel = OriginalBC;
    }
  });

  it("auto-refreshes session on /roles even when pe_last_school_slug cookie is absent", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (String(url).includes("/api/v1/auth/refresh")) {
        return Promise.resolve(
          new Response(JSON.stringify({ accessToken: "jwt-roles", expiresIn: 900 }), {
            status: 200,
          }),
        );
      }
      if (String(url).includes("/api/v1/auth/me")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "u-roles",
              email: "submgr@school.edu",
              firstName: "Sam",
              lastName: "SubMgr",
              roles: ["sub-mgr"],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });

    const originalPathname = window.location.pathname;
    window.history.replaceState(null, "", "/roles?role=role-1");
    try {
      const qc = new QueryClient();
      const { getByTestId } = render(
        <QueryClientProvider client={qc}>
          <AuthProvider>
            <AuthStatusProbe onContext={() => {}} />
          </AuthProvider>
        </QueryClientProvider>,
      );

      await waitFor(() => expect(getByTestId("auth-status").textContent).toBe("authenticated"));
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/api/v1/auth/refresh"))).toBe(
        true,
      );
    } finally {
      window.history.replaceState(null, "", originalPathname);
    }
  });
});
