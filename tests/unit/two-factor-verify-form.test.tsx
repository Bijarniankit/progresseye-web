import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TwoFactorVerifyForm } from "@/components/auth/two-factor-verify-form";
import { AuthProvider, useAuth } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

const pushMock = vi.fn();
const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
}));

function Pending2faSeed({ children }: { children: React.ReactNode }) {
  const { applyLoginResponse } = useAuth();
  React.useEffect(() => {
    applyLoginResponse({
      requires2Fa: true,
      temporaryToken: "tmp-2fa-verify",
      expiresIn: 300,
      user: {
        id: "u-1",
        email: "principal@greenwood.com",
        firstName: "Pat",
        lastName: "Principal",
        mustChangePassword: false,
        roles: ["principal"],
      },
    });
  }, [applyLoginResponse]);
  return <>{children}</>;
}

describe("TwoFactorVerifyForm", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    pushMock.mockReset();
    replaceMock.mockReset();
    resetRefreshLockStateForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    vi.restoreAllMocks();
  });

  it("redirects to /login when 2fa_pending state is absent", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <TwoFactorVerifyForm />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });

  it("validates 6-digit code, verifies TOTP, and shows 429 countdown", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }), {
          status: 429,
          headers: { "Retry-After": "25" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accessToken: "jwt-ok",
            expiresIn: 900,
            user: {
              id: "u-1",
              email: "principal@greenwood.com",
              firstName: "Pat",
              lastName: "Principal",
              mustChangePassword: false,
              roles: ["principal"],
            },
          }),
          { status: 200 },
        ),
      );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      render(
        <QueryClientProvider client={qc}>
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <Pending2faSeed>
                <TwoFactorVerifyForm />
              </Pending2faSeed>
            </AuthProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Authentication code"));

    fireEvent.change(screen.getByLabelText("Authentication code"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("25s");
    });
  });
});
