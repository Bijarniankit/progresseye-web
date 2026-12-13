import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JoinSchoolForm } from "@/components/auth/join-school-form";
import { AuthProvider } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
}));

function renderJoinSchool(strict = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
        <AuthProvider autoRefresh={false}>
          <JoinSchoolForm />
        </AuthProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
}

describe("JoinSchoolForm", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    pushMock.mockReset();
    resetRefreshLockStateForTests();
    window.history.replaceState(null, "", "/join-school");
  });

  afterEach(() => {
    global.fetch = originalFetch;
    resetRefreshLockStateForTests();
    window.history.replaceState(null, "", "/");
    vi.restoreAllMocks();
  });

  it("captures invite token under StrictMode, clears hash, sends token+password only, and routes 2FA-required role to /2fa/setup", async () => {
    const inviteToken = "invite-tok-999.secretABC";
    window.history.replaceState(null, "", `/join-school#token=${inviteToken}`);
    const setupJwt = `h.${btoa(JSON.stringify({ scope: "2fa_setup_pending" }))}.s`;

    let capturedBody: Record<string, unknown> | null = null;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).includes("/api/v1/auth/invites/join")) {
        capturedBody = JSON.parse(String(init?.body || "{}"));
        return Promise.resolve(
          new Response(
            JSON.stringify({
              requires2Fa: true,
              temporaryToken: setupJwt,
              expiresIn: 900,
              user: {
                id: "u-1",
                email: "principal@school.edu",
                firstName: "Pat",
                lastName: "Principal",
                roles: ["principal"],
              },
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ score: 4 }), { status: 200 }));
    });
    global.fetch = fetchMock;

    const { container } = renderJoinSchool(true);

    expect(window.location.hash).toBe("");
    expect(container.innerHTML).not.toContain(inviteToken);

    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "PrincipalPass1234!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "PrincipalPass1234!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/2fa/setup");
    });
    const joinPostCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/v1/auth/invites/join"),
    );
    expect(joinPostCalls).toHaveLength(1);
    expect(capturedBody).toEqual({
      token: inviteToken,
      password: "PrincipalPass1234!",
    });
  });

  it("activates non-2FA role directly with accessToken and shows completion state", async () => {
    window.history.replaceState(null, "", "/join-school#token=invite-teacher-1");
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/invites/join")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              accessToken: "jwt-teacher-1",
              expiresIn: 900,
              user: {
                id: "u-2",
                email: "teacher@school.edu",
                firstName: "Tara",
                lastName: "Teacher",
                roles: ["teacher"],
              },
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ score: 4 }), { status: 200 }));
    });

    renderJoinSchool();
    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "TeacherPass1234!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm Password"), {
      target: { value: "TeacherPass1234!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Account activated" })).toBeDefined();
    });
    expect(pushMock).not.toHaveBeenCalledWith("/2fa/setup");
  });

  it("shows link used or expired when reloaded without hash", () => {
    renderJoinSchool();
    expect(screen.getByRole("heading", { name: "Link used or expired" })).toBeDefined();
  });

  it("requires active session sign-out before accepting invite", async () => {
    window.history.replaceState(null, "", "/join-school#token=invite-tok-active");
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
            <JoinSchoolForm />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Active session detected" })).toBeDefined();
    });
  });
});
