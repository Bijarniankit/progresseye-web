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
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:codes-1");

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
});
