import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PasswordStrengthMeter } from "@/components/auth/password-strength-meter";

function renderMeter(password: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
        <PasswordStrengthMeter password={password} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("PasswordStrengthMeter", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("skips requests under 8 characters, debounces 300ms, and pauses on 429 Retry-After", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ score: 3 }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }), {
          status: 429,
          headers: { "Retry-After": "15" },
        }),
      );
    global.fetch = fetchMock;

    const { rerender } = renderMeter("short");
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <PasswordStrengthMeter password="StrongPass123!" />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await act(async () => {
      vi.advanceTimersByTime(350);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Strong")).toBeDefined();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <PasswordStrengthMeter password="AnotherPass123!" />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await act(async () => {
      vi.advanceTimersByTime(350);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toContain("15s");
  });
});
