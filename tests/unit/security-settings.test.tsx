import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSessionGate } from "@/components/app/app-session-gate";
import { SecuritySettingsView } from "@/components/app/security-settings-view";
import { AuthProvider, useAuth } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: replaceMock }),
  usePathname: () => "/settings/security",
}));

function Seed2faUser() {
  const { applyLoginResponse } = useAuth();
  React.useEffect(() => {
    applyLoginResponse({
      accessToken: "jwt-sec",
      expiresIn: 900,
      user: {
        id: "u-sec",
        email: "principal@heritage.edu",
        firstName: "Pat",
        lastName: "Principal",
        mustChangePassword: false,
        roles: ["principal"],
        isTwoFactorEnabled: true,
      } as never,
    });
  }, [applyLoginResponse]);
  return null;
}

function createSecurityFetchMock(options?: { sessionsError?: boolean }) {
  return vi.fn().mockImplementation((url: string, init?: RequestInit) => {
    const s = String(url);
    if (s.includes("/effective-permissions")) {
      return Promise.resolve(
        new Response(JSON.stringify({ permissions: [], roles: ["principal"] }), { status: 200 }),
      );
    }
    if (s.includes("/features/enabled")) {
      return Promise.resolve(
        new Response(JSON.stringify({ enabledFeatures: [] }), { status: 200 }),
      );
    }
    if (s.includes("/auth/sessions/") && init?.method === "DELETE") {
      return Promise.resolve(new Response(JSON.stringify({ message: "Revoked" }), { status: 200 }));
    }
    if (s.includes("/auth/sessions")) {
      if (options?.sessionsError) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "INTERNAL_ERROR", detail: "Failed to load." }), {
            status: 500,
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            sessions: [
              {
                id: "sess-current",
                clientType: "web",
                userAgent: null,
                ipAddress: null,
                createdAt: "2026-12-16T00:00:00Z",
                expiresAt: "2026-12-23T00:00:00Z",
                isCurrent: true,
              },
              {
                id: "sess-other",
                clientType: "web",
                userAgent: "Mozilla/5.0",
                ipAddress: "192.0.2.10",
                createdAt: "2026-12-15T00:00:00Z",
                expiresAt: "2026-12-22T00:00:00Z",
                isCurrent: false,
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    if (s.includes("/auth/change-password")) {
      return Promise.resolve(new Response(JSON.stringify({ message: "Changed" }), { status: 200 }));
    }
    if (s.includes("/auth/2fa/recovery/regenerate")) {
      return Promise.resolve(
        new Response(JSON.stringify({ recoveryCodes: ["NEW-1111", "NEW-2222"] }), {
          status: 200,
        }),
      );
    }
    if (s.includes("/auth/2fa/disable")) {
      return Promise.resolve(
        new Response(JSON.stringify({ message: "Disabled" }), { status: 200 }),
      );
    }
    if (s.includes("/auth/logout")) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (s.includes("/auth/me")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "u-sec",
            email: "principal@heritage.edu",
            firstName: "Pat",
            lastName: "Principal",
            roles: ["principal"],
            isTwoFactorEnabled: false,
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response("{}", { status: 200 }));
  });
}

function renderSecuritySettings() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider attribute="class" defaultTheme="light">
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <Seed2faUser />
            <AppSessionGate>
              <SecuritySettingsView />
            </AppSessionGate>
          </AuthProvider>
        </NextIntlClientProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("SecuritySettingsView", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetRefreshLockStateForTests();
    replaceMock.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    vi.restoreAllMocks();
  });

  it("renders active sessions with Current session badge and Not recorded for nullable fields", async () => {
    global.fetch = createSecurityFetchMock();
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    expect(screen.getByText("IP address: Not recorded")).toBeDefined();
    expect(screen.getByText("User agent: Not recorded")).toBeDefined();
    expect(screen.getByText("IP address: 192.0.2.10")).toBeDefined();
  });

  it("renders sessions error state with Retry button when sessions query fails", async () => {
    global.fetch = createSecurityFetchMock({ sessionsError: true });
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Could not load active sessions.")).toBeDefined();
    });
    expect(screen.getByRole("button", { name: "Retry" })).toBeDefined();
  });

  it("submits change-password and displays revoke-other-sessions message", async () => {
    global.fetch = createSecurityFetchMock();
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    fireEvent.change(
      screen.getByLabelText("Current password", { selector: "#security-current-password" }),
      { target: { value: "OldPassword123!" } },
    );
    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "NewStrongPass!2026" },
    });
    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "NewStrongPass!2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Password changed successfully. All other active sessions have been revoked.",
        ),
      ).toBeDefined();
    });
  });

  it("revokes another session after confirm dialog naming consequence", async () => {
    const fetchMock = createSecurityFetchMock();
    global.fetch = fetchMock;
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    const revokeButtons = screen.getAllByRole("button", { name: "Revoke" });
    const otherRevokeButton = revokeButtons[1];
    if (!otherRevokeButton) throw new Error("Expected second revoke button");
    fireEvent.click(otherRevokeButton);
    expect(screen.getByText("Revoke this session?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([u, init]) =>
            String(u).includes("/auth/sessions/sess-other") &&
            (init as RequestInit)?.method === "DELETE",
        ),
      ).toBe(true);
    });
  });

  it("revoking current session shows consequence confirm dialog and triggers logout", async () => {
    const fetchMock = createSecurityFetchMock();
    global.fetch = fetchMock;
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    const revokeButtons = screen.getAllByRole("button", { name: "Revoke" });
    const currentRevokeButton = revokeButtons[0];
    if (!currentRevokeButton) throw new Error("Expected first revoke button");
    fireEvent.click(currentRevokeButton);
    expect(screen.getByText("Revoke your current session?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/auth/logout"))).toBe(true);
    });
  });

  it("disables 2FA after confirm dialog naming session revocation consequence", async () => {
    global.fetch = createSecurityFetchMock();
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    fireEvent.change(
      screen.getByLabelText("Current password", { selector: "#disable-2fa-password" }),
      { target: { value: "NewStrongPass!2026" } },
    );
    fireEvent.change(screen.getByLabelText("6-digit authenticator code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Disable two-factor authentication" }));
    expect(screen.getByText("Disable two-factor authentication?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Two-factor authentication disabled. All other active sessions have been revoked.",
        ),
      ).toBeDefined();
    });
  });

  it("regenerates one-time recovery codes, attaches beforeunload warning, revokes Blob URL on timeout, and clears codes on unmount", async () => {
    global.fetch = createSecurityFetchMock();
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const createUrlSpy = vi.fn().mockReturnValue("blob:codes");
    const revokeUrlSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createUrlSpy, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeUrlSpy, configurable: true });
    const setTimeoutSpy = vi.spyOn(window, "setTimeout");
    try {
      const { unmount } = renderSecuritySettings();

      await waitFor(() => {
        expect(screen.getByText("Current session")).toBeDefined();
      });
      fireEvent.change(screen.getByLabelText("Current password", { selector: "#regen-password" }), {
        target: { value: "NewStrongPass!2026" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Regenerate recovery codes" }));
      expect(screen.getByText("Regenerate recovery codes?")).toBeDefined();
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

      await waitFor(() => {
        expect(screen.getByText("NEW-1111")).toBeDefined();
      });

      const beforeUnload = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(beforeUnload);
      expect(beforeUnload.defaultPrevented).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Download .txt" }));
      expect(createUrlSpy).toHaveBeenCalled();
      expect(setTimeoutSpy).toHaveBeenCalled();
      await waitFor(
        () => {
          expect(revokeUrlSpy).toHaveBeenCalledWith("blob:codes");
        },
        { timeout: 2500 },
      );

      unmount();
      expect(screen.queryByText("NEW-1111")).toBeNull();
    } finally {
      Object.defineProperty(URL, "createObjectURL", {
        value: origCreateObjectUrl,
        configurable: true,
      });
      Object.defineProperty(URL, "revokeObjectURL", {
        value: origRevokeObjectUrl,
        configurable: true,
      });
    }
  });

  it("canceling disable 2FA confirm dialog closes it without calling POST /auth/2fa/disable", async () => {
    const fetchMock = createSecurityFetchMock();
    global.fetch = fetchMock;
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    fireEvent.change(
      screen.getByLabelText("Current password", { selector: "#disable-2fa-password" }),
      { target: { value: "NewStrongPass!2026" } },
    );
    fireEvent.change(screen.getByLabelText("6-digit authenticator code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Disable two-factor authentication" }));
    expect(screen.getByText("Disable two-factor authentication?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Disable two-factor authentication?")).toBeNull();
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/auth/2fa/disable"))).toBe(false);
  });

  it("logout-everywhere confirm dialog does nothing on Cancel and calls POST /auth/logout-all once on Confirm", async () => {
    const fetchMock = createSecurityFetchMock();
    global.fetch = fetchMock;
    renderSecuritySettings();

    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    expect(screen.getByText("Sign out of all active sessions?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Sign out of all active sessions?")).toBeNull();
    expect(
      fetchMock.mock.calls.filter(([u]) => String(u).includes("/auth/logout-all")),
    ).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.filter(([u]) => String(u).includes("/auth/logout-all")),
      ).toHaveLength(1);
    });
  });
});
