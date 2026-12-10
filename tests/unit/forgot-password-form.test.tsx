import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

function renderForgotPassword() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
        <ForgotPasswordForm />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("ForgotPasswordForm", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("focuses first invalid field and shows generic confirmation without echoing email", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ message: "ok" }), { status: 200 }));

    renderForgotPassword();
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(document.activeElement).toBe(screen.getByLabelText("School Identifier"));

    fireEvent.change(screen.getByLabelText("School Identifier"), {
      target: { value: "greenwood" },
    });
    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "secret.user@greenwood.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Check your inbox" })).toBeDefined();
    });
    expect(document.body.textContent).not.toContain("secret.user@greenwood.com");
  });

  it("displays Retry-After countdown on 429 rate limit", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }), {
        status: 429,
        headers: { "Retry-After": "30" },
      }),
    );

    renderForgotPassword();
    fireEvent.change(screen.getByLabelText("School Identifier"), {
      target: { value: "greenwood" },
    });
    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "user@greenwood.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("30s");
    });
  });
});
