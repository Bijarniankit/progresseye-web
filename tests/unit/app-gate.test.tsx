import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSessionGate } from "@/components/app/app-session-gate";
import { AuthProvider, useAuth } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

let mockedPathname = "/dashboard";
const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: replaceMock }),
  usePathname: () => mockedPathname,
}));

function SeedAuth({ schoolSlug }: { schoolSlug?: string }) {
  const { applyLoginResponse } = useAuth();
  React.useEffect(() => {
    applyLoginResponse(
      {
        accessToken: "jwt-tenant-1",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "teacher@heritage.edu",
          firstName: "Tara",
          lastName: "Teacher",
          mustChangePassword: false,
          roles: ["teacher"],
        },
      },
      schoolSlug,
    );
  }, [applyLoginResponse, schoolSlug]);
  return null;
}

describe("AppSessionGate", () => {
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

  it("shows loading skeleton while session is loading and never flashes authenticated content", async () => {
    let resolveRefresh!: (v: Response) => void;
    global.fetch = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((res) => {
          resolveRefresh = res;
        }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider attribute="class" defaultTheme="light">
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh>
              <AppSessionGate>
                <div>SECRET_AUTHENTICATED_CONTENT</div>
              </AppSessionGate>
            </AuthProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByRole("status", { name: "Loading workspace" })).toBeDefined();
    expect(screen.queryByText("SECRET_AUTHENTICATED_CONTENT")).toBeNull();
    resolveRefresh(new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }));
  });

  it("shows retryable refresh-error banner on transient refresh failure without redirecting", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ code: "SERVICE_UNAVAILABLE" }), { status: 503 }),
      );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider attribute="class" defaultTheme="light">
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh>
              <AppSessionGate>
                <div>PROTECTED</div>
              </AppSessionGate>
            </AuthProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Retry session" })).toBeDefined();
    });
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("renders 2FA enrollment gate when /effective-permissions returns TWO_FACTOR_REQUIRED and refetches after completion", async () => {
    let enrolled = false;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      const s = String(url);
      if (s.includes("/effective-permissions")) {
        if (!enrolled) {
          return Promise.resolve(
            new Response(JSON.stringify({ code: "TWO_FACTOR_REQUIRED", detail: "2FA required" }), {
              status: 403,
            }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({ permissions: ["finance.invoice.read"], roles: ["accountant"] }),
            {
              status: 200,
            },
          ),
        );
      }
      if (s.includes("/features/enabled")) {
        return Promise.resolve(
          new Response(JSON.stringify({ enabledFeatures: [] }), { status: 200 }),
        );
      }
      if (s.includes("/2fa/setup")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "JBSWY3DPEHPK3PXP",
              uri: "otpauth://totp/ProgressEye:teacher@heritage.edu?secret=JBSWY3DPEHPK3PXP",
            }),
            { status: 200 },
          ),
        );
      }
      if (s.includes("/2fa/enable")) {
        enrolled = true;
        return Promise.resolve(
          new Response(JSON.stringify({ recoveryCodes: ["RC-1111"] }), { status: 200 }),
        );
      }
      if (s.includes("/auth/me")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "u-1",
              email: "teacher@heritage.edu",
              firstName: "Tara",
              lastName: "Teacher",
              roles: ["accountant"],
              isTwoFactorEnabled: true,
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider attribute="class" defaultTheme="light">
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <SeedAuth />
              <AppSessionGate>
                <div>WORKSPACE_UNLOCKED</div>
              </AppSessionGate>
            </AuthProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Set up two-factor authentication").length).toBeGreaterThanOrEqual(
        1,
      );
      expect(screen.getByDisplayValue("JBSWY3DPEHPK3PXP")).toBeDefined();
    });
    expect(screen.queryByText("WORKSPACE_UNLOCKED")).toBeNull();

    fireEvent.change(screen.getByLabelText("6-digit verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));

    await waitFor(() => {
      expect(screen.getByText("RC-1111")).toBeDefined();
    });
    fireEvent.click(screen.getByLabelText("I have saved my recovery codes"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByText("WORKSPACE_UNLOCKED")).toBeDefined();
    });
  });

  it("intercepts /settings/security with 2FA gate when /effective-permissions returns TWO_FACTOR_REQUIRED without calling change-password or logout-all", async () => {
    mockedPathname = "/settings/security";
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/effective-permissions")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ code: "TWO_FACTOR_REQUIRED", detail: "2FA enrollment required." }),
            { status: 403 },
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
              <SeedAuth />
              <AppSessionGate>
                <div>SECURITY_SETTINGS_CONTENT</div>
              </AppSessionGate>
            </AuthProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("Set up two-factor authentication").length).toBeGreaterThanOrEqual(
        1,
      );
    });
    expect(screen.queryByText("SECURITY_SETTINGS_CONTENT")).toBeNull();
    expect(screen.queryByRole("link", { name: "Dashboard" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Security Settings" })).toBeNull();
    expect(
      fetchMock.mock.calls.some(
        ([u]) =>
          String(u).includes("/auth/change-password") || String(u).includes("/auth/logout-all"),
      ),
    ).toBe(false);
    mockedPathname = "/dashboard";
  });

  it("hides mismatched pe_last_school_slug cookie when it disagrees with sessionSchoolSlug", async () => {
    document.cookie = "pe_last_school_slug=other-school; path=/";
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/effective-permissions")) {
        return Promise.resolve(
          new Response(JSON.stringify({ permissions: [], roles: ["teacher"] }), { status: 200 }),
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
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider attribute="class" defaultTheme="light">
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <SeedAuth schoolSlug="heritage-academy" />
              <AppSessionGate>
                <div>DASHBOARD_CONTENT</div>
              </AppSessionGate>
            </AuthProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("DASHBOARD_CONTENT")).toBeDefined();
    });
    expect(screen.queryByText("other-school")).toBeNull();
    expect(screen.getByText("School Workspace")).toBeDefined();
    document.cookie = "pe_last_school_slug=; path=/; max-age=0";
  });

  it("ignores first DNS label on staging-like hosts without NEXT_PUBLIC_TENANT_BASE_DOMAIN and resolves subdomain when configured", async () => {
    document.cookie = "pe_last_school_slug=; path=/; max-age=0";
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, hostname: "staging.progresseye.com" },
      configurable: true,
    });
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/effective-permissions")) {
        return Promise.resolve(
          new Response(JSON.stringify({ permissions: [], roles: ["teacher"] }), { status: 200 }),
        );
      }
      if (String(url).includes("/features/enabled")) {
        return Promise.resolve(
          new Response(JSON.stringify({ enabledFeatures: [] }), { status: 200 }),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    try {
      const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const { unmount } = render(
        <QueryClientProvider client={qc1}>
          <ThemeProvider attribute="class" defaultTheme="light">
            <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
              <AuthProvider autoRefresh={false}>
                <SeedAuth />
                <AppSessionGate>
                  <div>STAGING_HOST_CONTENT</div>
                </AppSessionGate>
              </AuthProvider>
            </NextIntlClientProvider>
          </ThemeProvider>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText("STAGING_HOST_CONTENT")).toBeDefined();
      });
      expect(screen.queryByText("staging")).toBeNull();
      expect(screen.getByText("School Workspace")).toBeDefined();
      unmount();

      vi.stubEnv("NEXT_PUBLIC_TENANT_BASE_DOMAIN", "progresseye.com");
      Object.defineProperty(window, "location", {
        value: { ...originalLocation, hostname: "oakridge.progresseye.com" },
        configurable: true,
      });

      const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc2}>
          <ThemeProvider attribute="class" defaultTheme="light">
            <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
              <AuthProvider autoRefresh={false}>
                <SeedAuth />
                <AppSessionGate>
                  <div>TENANT_HOST_CONTENT</div>
                </AppSessionGate>
              </AuthProvider>
            </NextIntlClientProvider>
          </ThemeProvider>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText("TENANT_HOST_CONTENT")).toBeDefined();
      });
      expect(screen.getByText("oakridge")).toBeDefined();
    } finally {
      vi.unstubAllEnvs();
      Object.defineProperty(window, "location", { value: originalLocation, configurable: true });
    }
  });
});
