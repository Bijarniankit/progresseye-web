import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import { AuthProvider } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

function renderVerifyEmail(strict = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
        <AuthProvider autoRefresh={false}>
          <VerifyEmailForm />
        </AuthProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
}

describe("VerifyEmailForm", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetRefreshLockStateForTests();
    window.history.replaceState(null, "", "/verify-email");
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    window.history.replaceState(null, "", "/");
    vi.restoreAllMocks();
  });

  it("reads fragment token once under StrictMode without auto-POSTing, then verifies on click and clears hash", async () => {
    window.history.replaceState(null, "", "/verify-email#token=verify-tok-1");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ message: "Verified" }), { status: 200 }));
    global.fetch = fetchMock;

    renderVerifyEmail(true);

    expect(window.location.hash).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();

    const confirmButton = screen.getByRole("button", { name: "Confirm your email" });
    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Email verified" })).toBeDefined();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows expired card with generic resend confirmation when reloaded without hash", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ message: "Sent" }), { status: 200 }));

    renderVerifyEmail();

    expect(screen.getByRole("heading", { name: "Link used or expired" })).toBeDefined();
    fireEvent.change(screen.getByLabelText("School Identifier"), {
      target: { value: "greenwood" },
    });
    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "unverified@greenwood.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send verification email" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Check your inbox" })).toBeDefined();
    });
    expect(document.body.textContent).not.toContain("unverified@greenwood.com");
  });

  it("requires active session sign-out before verifying email", async () => {
    window.history.replaceState(null, "", "/verify-email#token=verify-tok-2");
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/refresh")) {
        return Promise.resolve(
          new Response(JSON.stringify({ accessToken: "jwt-1", expiresIn: 900 }), { status: 200 }),
        );
      }
      if (String(url).includes("/api/v1/auth/me")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "u-1",
              email: "signedin@school.edu",
              firstName: "Signed",
              lastName: "In",
              roles: ["teacher"],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ message: "ok" }), { status: 200 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh>
            <VerifyEmailForm />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Active session detected" })).toBeDefined();
    });
  });
});
