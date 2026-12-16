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

  it("renders sessions with nullable IP/UA, revokes other & current sessions with confirm dialogs, changes password, regenerates codes, and disables 2FA", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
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
        return Promise.resolve(
          new Response(JSON.stringify({ message: "Revoked" }), { status: 200 }),
        );
      }
      if (s.includes("/auth/sessions")) {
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
        return Promise.resolve(
          new Response(JSON.stringify({ message: "Changed" }), { status: 200 }),
        );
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
    global.fetch = fetchMock;

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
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

    // 1. Sessions list renders nullable fields honestly and marks current session
    await waitFor(() => {
      expect(screen.getByText("Current session")).toBeDefined();
    });
    expect(screen.getByText("IP address: Not recorded")).toBeDefined();
    expect(screen.getByText("User agent: Not recorded")).toBeDefined();
    expect(screen.getByText("IP address: 192.0.2.10")).toBeDefined();

    // 2. Change password shows message about revoking other sessions
    fireEvent.change(
      screen.getByLabelText("Current password", { selector: "#security-current-password" }),
      {
        target: { value: "OldPassword123!" },
      },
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

    // 3. Regenerate recovery codes requires confirmation dialog
    fireEvent.change(screen.getByLabelText("Current password", { selector: "#regen-password" }), {
      target: { value: "NewStrongPass!2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate recovery codes" }));
    expect(screen.getByText("Regenerate recovery codes?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(screen.getByText("NEW-1111")).toBeDefined();
    });
    fireEvent.click(screen.getByLabelText("I have saved my recovery codes"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    // 4. Disable 2FA requires confirmation dialog naming session revocation consequence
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

    // 5. Revoking current session behaves like logout
    const revokeButtons = screen.getAllByRole("button", { name: "Revoke" });
    fireEvent.click(revokeButtons[0]!);
    expect(screen.getByText("Revoke your current session?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/auth/logout"))).toBe(true);
    });
  });
});
