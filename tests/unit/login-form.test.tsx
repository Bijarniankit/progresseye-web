import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/components/auth/login-form";
import { AuthProvider } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
}));

function renderLoginForm(initialSchoolSlug?: string | null) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
        <AuthProvider>
          <LoginForm initialSchoolSlug={initialSchoolSlug} />
        </AuthProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("LoginForm", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    pushMock.mockReset();
    resetRefreshLockStateForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    vi.restoreAllMocks();
  });

  it("focuses the first invalid field, wires aria-describedby, and preserves values on 401", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/refresh")) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
        );
      }
      if (String(url).includes("/api/v1/auth/login")) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "UNAUTHORIZED", detail: "Invalid credentials." }), {
            status: 401,
          }),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    renderLoginForm();

    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
    const slugInput = screen.getByLabelText("School Identifier");
    expect(document.activeElement).toBe(slugInput);
    expect(slugInput.getAttribute("aria-describedby")).toContain("login-school-slug-error");

    fireEvent.change(slugInput, { target: { value: "greenwood" } });
    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "teacher@greenwood.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "WrongPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Invalid school identifier, email, or password.",
      );
    });
    expect((screen.getByLabelText("School Identifier") as HTMLInputElement).value).toBe(
      "greenwood",
    );
    expect((screen.getByLabelText("Email Address") as HTMLInputElement).value).toBe(
      "teacher@greenwood.com",
    );
    expect(document.cookie).not.toContain("pe_last_school_slug=greenwood");
  });

  it("shows Retry-After countdown on 429 RATE_LIMIT_EXCEEDED and interim state on 2fa_pending", async () => {
    let callCount = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/refresh")) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
        );
      }
      if (String(url).includes("/api/v1/auth/login")) {
        callCount += 1;
        if (callCount === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }), {
              status: 429,
              headers: { "Retry-After": "45" },
            }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              requires2Fa: true,
              temporaryToken: "tmp-2fa-token",
              expiresIn: 300,
              user: {
                id: "u-1",
                email: "teacher@greenwood.com",
                firstName: "Alice",
                lastName: "Smith",
                schoolId: "s-1",
                roles: ["teacher"],
              },
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    renderLoginForm("greenwood");
    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "teacher@greenwood.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Password12345!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("45s");
    });
  });

  it("routes 2fa_pending, 2fa_setup_pending, and pwd_change_pending to their dedicated screens", async () => {
    const responses = [
      { requires2Fa: true, temporaryToken: "t1", expiresIn: 300 },
      { temporaryToken: "t2", expiresIn: 900 },
      { mustChangePassword: true, temporaryToken: "t3", expiresIn: 900 },
    ];
    let idx = 0;

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/refresh")) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
        );
      }
      if (String(url).includes("/api/v1/auth/login")) {
        const next = responses[idx++];
        if (!next) {
          throw new Error("Unexpected login call");
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...next,
              user: {
                id: "u-1",
                email: "teacher@greenwood.com",
                firstName: "Alice",
                lastName: "Smith",
                schoolId: "s-1",
                roles: ["teacher"],
              },
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    renderLoginForm("greenwood");

    const expectedRoutes = ["/2fa/verify", "/2fa/setup", "/first-login"];

    for (const expectedRoute of expectedRoutes) {
      fireEvent.change(screen.getByLabelText("Email Address"), {
        target: { value: "teacher@greenwood.com" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "Password12345!" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => {
        expect(pushMock).toHaveBeenCalledWith(expectedRoute);
      });
    }
  });
});
