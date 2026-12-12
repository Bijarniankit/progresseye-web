import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstLoginForm } from "@/components/auth/first-login-form";
import { AuthProvider, useAuth } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

const pushMock = vi.fn();
const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
}));

function PendingSeed({ children, seed }: { children: React.ReactNode; seed: boolean }) {
  const { applyLoginResponse } = useAuth();
  React.useEffect(() => {
    if (seed) {
      applyLoginResponse({
        mustChangePassword: true,
        temporaryToken: "tmp-first-login",
        expiresIn: 900,
        user: {
          id: "u-1",
          email: "teacher@greenwood.com",
          firstName: "Tara",
          lastName: "Teacher",
          mustChangePassword: true,
          roles: ["teacher"],
        },
      });
    }
  }, [seed, applyLoginResponse]);
  return <>{children}</>;
}

describe("FirstLoginForm", () => {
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

  it("redirects to /login when pendingState is absent (e.g. reload)", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <FirstLoginForm />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });

  it("submits permanent password with temporaryToken and navigates cleanly", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/first-login-password")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              accessToken: "jwt-final",
              expiresIn: 900,
              user: {
                id: "u-1",
                email: "teacher@greenwood.com",
                firstName: "Tara",
                lastName: "Teacher",
                mustChangePassword: false,
                roles: ["teacher"],
              },
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ score: 4 }), { status: 200 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      render(
        <QueryClientProvider client={qc}>
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <PendingSeed seed>
                <FirstLoginForm />
              </PendingSeed>
            </AuthProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );
    });

    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "PermanentPass1234!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "PermanentPass1234!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save password and continue" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/login");
    });
  });
});
