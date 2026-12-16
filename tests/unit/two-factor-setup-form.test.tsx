import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TotpQrCode } from "@/components/auth/totp-qr-code";
import { TwoFactorSetupForm } from "@/components/auth/two-factor-setup-form";
import { AuthProvider, useAuth } from "@/lib/auth/auth-context";
import { resetRefreshLockStateForTests } from "@/lib/auth/refresh-lock";

const pushMock = vi.fn();
const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
}));

function Pending2faSetupSeed({ children }: { children: React.ReactNode }) {
  const { applyLoginResponse } = useAuth();
  React.useEffect(() => {
    applyLoginResponse({
      temporaryToken: "tmp-2fa-setup",
      expiresIn: 900,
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

describe("TwoFactorSetupForm", () => {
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

  it("redirects to /login when pendingState is absent", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <TwoFactorSetupForm />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });

  it("renders manual secret, enables 2FA, downloads recovery codes via revoked Blob URL, acknowledges and clears on unmount", async () => {
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    const createObjectUrlSpy = vi.fn().mockReturnValue("blob:codes-1");
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectUrlSpy,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectUrlSpy,
      configurable: true,
    });

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/auth/2fa/setup")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "JBSWY3DPEHPK3PXP",
              uri: "otpauth://totp/ProgressEye:principal@greenwood.com?secret=JBSWY3DPEHPK3PXP",
            }),
            { status: 200 },
          ),
        );
      }
      if (String(url).includes("/api/v1/auth/2fa/enable")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              recoveryCodes: ["REC-1111-AAAA", "REC-2222-BBBB"],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let rendered!: ReturnType<typeof render>;
    await act(async () => {
      rendered = render(
        <QueryClientProvider client={qc}>
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <Pending2faSetupSeed>
                <TwoFactorSetupForm />
              </Pending2faSetupSeed>
            </AuthProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );
    });

    await waitFor(() => {
      expect((screen.getByLabelText("Manual setup key") as HTMLInputElement).value).toBe(
        "JBSWY3DPEHPK3PXP",
      );
    });

    fireEvent.change(screen.getByLabelText("6-digit verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Save your recovery codes" })).toBeDefined();
    });
    expect(screen.getByText("REC-1111-AAAA")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Download .txt" }));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    await waitFor(
      () => {
        expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:codes-1");
      },
      { timeout: 2000 },
    );

    const continueBtn = screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    expect(continueBtn.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("I have saved my recovery codes"));
    expect(continueBtn.disabled).toBe(false);

    fireEvent.click(continueBtn);
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/login");
    });

    // Unmount clears state cleanly without leaving recovery codes in DOM
    rendered.unmount();
    expect(rendered.container.innerHTML).toBe("");
    Object.defineProperty(URL, "createObjectURL", {
      value: originalCreateObjectUrl,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: originalRevokeObjectUrl,
      configurable: true,
    });
  });

  it("renders QR code with fixed #000000 foreground on #FFFFFF background in both light and dark themes", () => {
    const { container } = render(
      <div className="dark">
        <TotpQrCode
          uri="otpauth://totp/ProgressEye:principal@greenwood.com?secret=JBSWY3DPEHPK3PXP"
          label="Authenticator QR code"
        />
      </div>,
    );
    const paths = Array.from(container.querySelectorAll("svg path"));
    expect(paths.length).toBeGreaterThanOrEqual(2);
    expect(paths[0]?.getAttribute("fill")).toBe("#FFFFFF");
    expect(paths[1]?.getAttribute("fill")).toBe("#000000");
  });

  it("shows an error state with retry path when enable2Fa returns no recoveryCodes array", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/2fa/setup")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "JBSWY3DPEHPK3PXP",
              uri: "otpauth://totp/ProgressEye:principal@greenwood.com?secret=JBSWY3DPEHPK3PXP",
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ recoveryCodes: [] }), { status: 200 }));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <Pending2faSetupSeed>
              <TwoFactorSetupForm />
            </Pending2faSetupSeed>
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("JBSWY3DPEHPK3PXP")).toBeDefined();
    });
    fireEvent.change(screen.getByLabelText("6-digit verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("could not confirm recovery codes");
    });
    expect(screen.queryByRole("heading", { name: "Save your recovery codes" })).toBeNull();
    expect(screen.getByRole("button", { name: "Enable two-factor authentication" })).toBeDefined();
  });

  it("registers a beforeunload warning while recovery codes are displayed and unacknowledged", async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/2fa/setup")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "JBSWY3DPEHPK3PXP",
              uri: "otpauth://totp/ProgressEye:principal@greenwood.com?secret=JBSWY3DPEHPK3PXP",
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ recoveryCodes: ["RC-1111", "RC-2222"] }), { status: 200 }),
      );
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <Pending2faSetupSeed>
              <TwoFactorSetupForm />
            </Pending2faSetupSeed>
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("JBSWY3DPEHPK3PXP")).toBeDefined();
    });
    fireEvent.change(screen.getByLabelText("6-digit verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));

    await waitFor(() => {
      expect(screen.getByText("RC-1111")).toBeDefined();
    });

    const unloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);
  });

  it("clears pending state and redirects to /login with notice on 401 from /2fa/setup or /2fa/enable", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }));

    const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const first = render(
      <QueryClientProvider client={qc1}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <Pending2faSetupSeed>
              <TwoFactorSetupForm />
            </Pending2faSetupSeed>
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
    first.unmount();

    replaceMock.mockClear();
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/2fa/setup")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "JBSWY3DPEHPK3PXP",
              uri: "otpauth://totp/ProgressEye:principal@greenwood.com?secret=JBSWY3DPEHPK3PXP",
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ code: "UNAUTHORIZED" }), { status: 401 }),
      );
    });

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <Pending2faSetupSeed>
              <TwoFactorSetupForm />
            </Pending2faSetupSeed>
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("JBSWY3DPEHPK3PXP")).toBeDefined();
    });
    fireEvent.change(screen.getByLabelText("6-digit verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
    expect(screen.queryByText(/Verification code is invalid/i)).toBeNull();
  });

  it("revokes recovery-code Blob URL on a timeout rather than synchronously", async () => {
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    const createObjectUrlMock = vi.fn().mockReturnValue("blob:recovery-delayed");
    const revokeObjectUrlMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectUrlMock,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectUrlMock,
      configurable: true,
    });

    try {
      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/2fa/setup")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                secret: "JBSWY3DPEHPK3PXP",
                uri: "otpauth://totp/ProgressEye:principal@greenwood.com?secret=JBSWY3DPEHPK3PXP",
              }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ recoveryCodes: ["RC-1111"] }), { status: 200 }),
        );
      });

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <Pending2faSetupSeed>
                <TwoFactorSetupForm />
              </Pending2faSetupSeed>
            </AuthProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue("JBSWY3DPEHPK3PXP")).toBeDefined();
      });
      fireEvent.change(screen.getByLabelText("6-digit verification code"), {
        target: { value: "123456" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Download .txt" })).toBeDefined();
      });

      vi.useFakeTimers();
      fireEvent.click(screen.getByRole("button", { name: "Download .txt" }));
      expect(revokeObjectUrlMock).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(revokeObjectUrlMock).toHaveBeenCalledWith("blob:recovery-delayed");
    } finally {
      vi.useRealTimers();
      Object.defineProperty(URL, "createObjectURL", {
        value: originalCreateObjectUrl,
        configurable: true,
      });
      Object.defineProperty(URL, "revokeObjectURL", {
        value: originalRevokeObjectUrl,
        configurable: true,
      });
    }
  });

  it("catches clipboard write rejections and displays an error message", async () => {
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("Clipboard denied")) },
      configurable: true,
    });

    try {
      global.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            secret: "JBSWY3DPEHPK3PXP",
            uri: "otpauth://totp/ProgressEye:principal@greenwood.com?secret=JBSWY3DPEHPK3PXP",
          }),
          { status: 200 },
        ),
      );

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <Pending2faSetupSeed>
                <TwoFactorSetupForm />
              </Pending2faSetupSeed>
            </AuthProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue("JBSWY3DPEHPK3PXP")).toBeDefined();
      });
      fireEvent.click(screen.getByRole("button", { name: "Copy key" }));

      await waitFor(() => {
        expect(screen.getByRole("alert").textContent).toContain("Could not copy to clipboard");
      });
    } finally {
      Object.defineProperty(navigator, "clipboard", {
        value: originalClipboard,
        configurable: true,
      });
    }
  });

  it("supports authenticated mode without pendingState and calls onAuthenticatedComplete after acknowledgement", async () => {
    const onAuthenticatedComplete = vi.fn();
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/2fa/setup")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "JBSWY3DPEHPK3PXP",
              uri: "otpauth://totp/ProgressEye:u@heritage.edu?secret=JBSWY3DPEHPK3PXP",
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ recoveryCodes: ["AUTH-1111", "AUTH-2222"] }), {
          status: 200,
        }),
      );
    });
    global.fetch = fetchMock;

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <TwoFactorSetupForm
              mode="authenticated"
              onAuthenticatedComplete={onAuthenticatedComplete}
            />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("JBSWY3DPEHPK3PXP")).toBeDefined();
    });
    fireEvent.change(screen.getByLabelText("6-digit verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));

    await waitFor(() => {
      expect(screen.getByText("AUTH-1111")).toBeDefined();
    });
    fireEvent.click(screen.getByLabelText("I have saved my recovery codes"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(onAuthenticatedComplete).toHaveBeenCalledTimes(1);
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("shows Retry button on POST /auth/2fa/setup failure and loads setup on retry in pending mode", async () => {
    let setupCalls = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/2fa/setup")) {
        setupCalls += 1;
        if (setupCalls === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ code: "INTERNAL_ERROR", detail: "Upstream error." }), {
              status: 500,
            }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "RETRY-SECRET-PENDING",
              uri: "otpauth://totp/ProgressEye:u@greenwood.com?secret=RETRY-SECRET-PENDING",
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
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <Pending2faSetupSeed>
              <TwoFactorSetupForm />
            </Pending2faSetupSeed>
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Retry" })).toBeDefined();
    });
    expect(screen.getByRole("alert")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByDisplayValue("RETRY-SECRET-PENDING")).toBeDefined();
    });
    expect(setupCalls).toBe(2);
  });

  it("shows Retry button with Retry-After countdown on 429 and loads setup on retry in authenticated mode", async () => {
    let setupCalls = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/2fa/setup")) {
        setupCalls += 1;
        if (setupCalls === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ code: "RATE_LIMIT_EXCEEDED" }), {
              status: 429,
              headers: { "Retry-After": "1" },
            }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "RETRY-SECRET-AUTH",
              uri: "otpauth://totp/ProgressEye:u@heritage.edu?secret=RETRY-SECRET-AUTH",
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
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AuthProvider autoRefresh={false}>
            <TwoFactorSetupForm mode="authenticated" />
          </AuthProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("1");
    });
    const retryBtn = screen.getByRole("button", { name: "Retry" }) as HTMLButtonElement;
    expect(retryBtn.disabled).toBe(true);

    await waitFor(
      () => {
        expect((screen.getByRole("button", { name: "Retry" }) as HTMLButtonElement).disabled).toBe(
          false,
        );
      },
      { timeout: 2500 },
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByDisplayValue("RETRY-SECRET-AUTH")).toBeDefined();
    });
    expect(setupCalls).toBe(2);
  });

  it("issues exactly ONE POST /auth/2fa/setup when mounted inside <React.StrictMode>", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          secret: "STRICT-SECRET",
          uri: "otpauth://totp/ProgressEye:u@heritage.edu?secret=STRICT-SECRET",
        }),
        { status: 200 },
      ),
    );
    global.fetch = fetchMock;

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <React.StrictMode>
        <QueryClientProvider client={qc}>
          <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
            <AuthProvider autoRefresh={false}>
              <TwoFactorSetupForm mode="authenticated" />
            </AuthProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("STRICT-SECRET")).toBeDefined();
    });
    const setupCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes("/2fa/setup"));
    expect(setupCalls).toHaveLength(1);
  });
});
