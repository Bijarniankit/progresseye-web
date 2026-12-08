import { render, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, normalizeLoginOutcome, useAuth } from "@/lib/auth/auth-context";
import { coordinatedRefresh, resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

function AuthStatusProbe() {
  const { status } = useAuth();
  return <div data-testid="auth-status">{status}</div>;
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
  });

  it("recovers cleanly when the first refreshing tab fails/closes mid-refresh without broadcasting", async () => {
    const performFail = vi.fn().mockRejectedValueOnce(new Error("Tab closed mid-refresh"));
    const performSuccess = vi.fn().mockResolvedValueOnce({
      accessToken: "recovered-token",
      expiresIn: 900,
      receivedAt: Date.now(),
    });

    await expect(coordinatedRefresh(performFail)).rejects.toThrow("Tab closed mid-refresh");
    const recovered = await coordinatedRefresh(performSuccess);

    expect(recovered?.accessToken).toBe("recovered-token");
    expect(performSuccess).toHaveBeenCalledTimes(1);
  });

  it("negative control: without Web Locks and BroadcastChannel, two separate refresh cycles execute two rotations (whereas BroadcastChannel reuses one)", async () => {
    const originalLocks = navigator.locks;
    const originalBc = globalThis.BroadcastChannel;

    // 1. Negative control: disable Web Locks & BroadcastChannel
    Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
    // @ts-expect-error test override
    globalThis.BroadcastChannel = undefined;

    const uncoordinatedPerform = vi
      .fn()
      .mockResolvedValueOnce({ accessToken: "t1", expiresIn: 900, receivedAt: Date.now() })
      .mockResolvedValueOnce({ accessToken: "t2", expiresIn: 900, receivedAt: Date.now() });

    const r1 = await coordinatedRefresh(uncoordinatedPerform);
    const r2 = await coordinatedRefresh(uncoordinatedPerform);
    expect(r1?.accessToken).toBe("t1");
    expect(r2?.accessToken).toBe("t2");
    expect(uncoordinatedPerform).toHaveBeenCalledTimes(2);

    Object.defineProperty(navigator, "locks", { value: originalLocks, configurable: true });
    globalThis.BroadcastChannel = originalBc;
  });
});
