import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { AuthProvider } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

function renderResetPassword(strict = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
        <AuthProvider autoRefresh={false}>
          <ResetPasswordForm />
        </AuthProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
}

describe("ResetPasswordForm", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    resetRefreshLockStateForTests();
    window.history.replaceState(null, "", "/reset-password");
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    window.history.replaceState(null, "", "/");
    vi.restoreAllMocks();
  });

  it("captures fragment token once under StrictMode, clears hash, never renders token in DOM, and keeps no token in inputs on failure", async () => {
    const secretToken = "reset-tok-123.secretXYZ";
    window.history.replaceState(null, "", `/reset-password#token=${secretToken}`);

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/reset-password")) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "BAD_REQUEST" }), { status: 400 }),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });
    global.fetch = fetchMock;

    const { container } = renderResetPassword(true);

    expect(window.location.hash).toBe("");
    expect(container.innerHTML).not.toContain(secretToken);

    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "NewSecurePass1234!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "NewSecurePass1234!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeDefined();
    });
    const resetPostCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/v1/auth/reset-password"),
    );
    expect(resetPostCalls).toHaveLength(1);
    expect(container.innerHTML).not.toContain(secretToken);
    expect(window.location.href).not.toContain(secretToken);
  });

  it("handles malformed percent-encoded URL fragment without crashing", () => {
    window.history.replaceState(null, "", "/reset-password#%E0%A4%A");
    renderResetPassword();
    expect(window.location.hash).toBe("");
    expect(screen.getByRole("heading", { name: "Link used or expired" })).toBeDefined();
  });

  it("shows link used or expired state when reloaded without a hash", () => {
    renderResetPassword();
    expect(screen.getByRole("heading", { name: "Link used or expired" })).toBeDefined();
    expect(
      screen.getByRole("link", { name: "Request a new reset link" }).getAttribute("href"),
    ).toBe("/forgot-password");
  });

  it("requires active session sign-out before continuing with a reset token", async () => {
    window.history.replaceState(null, "", "/reset-password#token=reset-tok-active");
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
      return Promise.resolve(new Response(null, { status: 204 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh>
            <ResetPasswordForm />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Active session detected" })).toBeDefined();
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign out and continue" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Choose a new password" })).toBeDefined();
    });
  });

  it("does not block form submission when POST /auth/password-strength returns 429", async () => {
    window.history.replaceState(null, "", "/reset-password#token=reset-tok-429");
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/auth/password-strength")) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }), {
            status: 429,
            headers: { "Retry-After": "45" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ message: "Password reset" }), { status: 200 }),
      );
    });
    global.fetch = fetchMock;

    renderResetPassword();

    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "VeryStrongPass!2026" },
    });
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes("/auth/password-strength")),
      ).toBe(true);
    });

    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "VeryStrongPass!2026" },
    });
    const submitBtn = screen.getByRole("button", { name: "Update password" });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Password updated" })).toBeDefined();
    });
  });
});
