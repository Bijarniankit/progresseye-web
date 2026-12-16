import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSessionGate } from "@/components/app/app-session-gate";
import { DashboardOverview } from "@/components/app/dashboard-overview";
import { AuthProvider, useAuth } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
}));

function SeedCustomUser({ isTwoFactorEnabled }: { isTwoFactorEnabled: boolean }) {
  const { applyLoginResponse } = useAuth();
  React.useEffect(() => {
    applyLoginResponse({
      accessToken: "jwt-custom",
      expiresIn: 900,
      user: {
        id: "u-2",
        email: "custom@heritage.edu",
        firstName: "Sam",
        lastName: "Custom",
        mustChangePassword: false,
        roles: ["custom_bursar"],
        isTwoFactorEnabled,
      } as never,
    });
  }, [applyLoginResponse, isTwoFactorEnabled]);
  return null;
}

describe("DashboardOverview", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetRefreshLockStateForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    vi.restoreAllMocks();
  });

  it("drives capability cards from a custom permission set without role-name branching and shows no roadmap copy", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/effective-permissions")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              permissions: ["finance.invoice.read", "people.student.read"],
              roles: ["custom_bursar"],
            }),
            { status: 200 },
          ),
        );
      }
      if (String(url).includes("/features/enabled")) {
        return Promise.resolve(
          new Response(JSON.stringify({ enabledFeatures: [] }), { status: 200 }),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider attribute="class" defaultTheme="light">
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <SeedCustomUser isTwoFactorEnabled />
              <AppSessionGate>
                <DashboardOverview />
              </AppSessionGate>
            </AuthProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Welcome back, Sam")).toBeDefined();
      expect(screen.getByText("Fees & billing")).toBeDefined();
    });

    expect(screen.getByText("Two-factor protection active")).toBeDefined();
    expect(screen.getByText("Students & staff")).toBeDefined();
    expect(screen.queryByText("Roles & user access")).toBeNull();
    expect(container.textContent).not.toMatch(/Phase 14|Coming in/i);
  });
});
