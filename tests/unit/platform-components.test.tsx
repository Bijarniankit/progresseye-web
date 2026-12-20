import messages from "@messages/en.json";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformFirstLoginForm } from "@/components/platform/platform-first-login-form";
import { PlatformLoginForm } from "@/components/platform/platform-login-form";
import { PlatformRecoveryCodesPanel } from "@/components/platform/platform-recovery-codes-panel";
import {
  CANONICAL_PLATFORM_FEATURE_KEYS,
  PlatformSchoolsWorkspace,
} from "@/components/platform/platform-schools-workspace";
import { PlatformTwoFactorForm } from "@/components/platform/platform-two-factor-form";
import { ApiProblemError, setInMemoryPlatformToken } from "@/lib/api/client";
import {
  ErrorCode,
  PlatformLoginResponseDtoScope,
  type PlatformSchoolListResponseDtoItemsItem,
  PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey,
} from "@/lib/api/generated/model";
import { PlatformAuthProvider, usePlatformAuth } from "@/lib/platform/platform-auth-context";
import { mapPlatformApiError } from "@/lib/platform/platform-error-helpers";

const routerPush = vi.fn();
const routerReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPush,
    replace: routerReplace,
  }),
  usePathname: () => "/platform/schools",
}));

vi.mock("@/components/auth/password-strength-meter", () => ({
  PasswordStrengthMeter: ({ password }: { password: string }) =>
    password ? <div data-testid="strength-meter-probe">strength:{password.length}</div> : null,
}));

vi.mock("@/components/auth/totp-qr-code", () => ({
  default: ({ uri }: { uri: string }) => <div data-testid="qr-code-probe">{uri}</div>,
}));

function PendingSeed({
  scope,
  children,
}: {
  scope: PlatformLoginResponseDtoScope;
  children: React.ReactNode;
}) {
  const { pendingState, applyPlatformLoginResponse } = usePlatformAuth();
  React.useEffect(() => {
    if (!pendingState) {
      applyPlatformLoginResponse({
        mustChangePassword: scope === PlatformLoginResponseDtoScope.platform_pwd_change_pending,
        requires2Fa: true,
        scope,
        temporaryToken: "pending-jwt",
        expiresIn: 300,
      });
    }
  }, [pendingState, scope, applyPlatformLoginResponse]);

  if (!pendingState) return null;
  return <>{children}</>;
}

const SAMPLE_SCHOOL: PlatformSchoolListResponseDtoItemsItem = {
  id: "11111111-1111-4111-8111-111111111001",
  name: "Heritage Public Academy",
  slug: "heritage-academy",
  plan: { slug: "growth", name: "Growth" },
  isActive: true,
  createdAt: "2026-12-01T10:00:00.000Z",
  features: [
    {
      featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.biometric_attendance,
      isEnabled: false,
    },
    {
      featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.online_payments,
      isEnabled: true,
    },
    {
      featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.transport_gps,
      isEnabled: false,
    },
    {
      featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.hostel_management,
      isEnabled: false,
    },
    {
      featureKey: PlatformSchoolListResponseDtoItemsItemFeaturesItemFeatureKey.counseling_notes,
      isEnabled: false,
    },
  ],
};

describe("PlatformFirstLoginForm", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    setInMemoryPlatformToken(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("does not enforce a client-side minimum password length, reuses strength meter, and surfaces server VALIDATION_ERROR invalidParams", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: ErrorCode.VALIDATION_ERROR,
          detail: "This message must not be matched",
          invalidParams: [{ name: "newPassword", reason: "Must be longer per server policy." }],
        }),
        { status: 400 },
      ),
    );
    global.fetch = fetchMock;

    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider>
          <PendingSeed scope={PlatformLoginResponseDtoScope.platform_pwd_change_pending}>
            <PlatformFirstLoginForm />
          </PendingSeed>
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );

    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "short" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "short" } });
    expect(screen.getByTestId("strength-meter-probe").textContent).toBe("strength:5");

    fireEvent.click(screen.getByRole("button", { name: "Save password & continue" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("Must be longer per server policy.")).toBeInTheDocument();
  });
});

describe("PlatformTwoFactorForm & PlatformRecoveryCodesPanel", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    setInMemoryPlatformToken(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("issues exactly one setup POST under StrictMode, allows Retry after failure, and handles missing recoveryCodes error", async () => {
    let setupCalls = 0;
    let enableCalls = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/platform/auth/2fa/setup")) {
        setupCalls += 1;
        if (setupCalls === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ code: ErrorCode.INTERNAL_SERVER_ERROR }), {
              status: 500,
            }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              secret: "JBSWY3DPEHPK3PXP",
              uri: "otpauth://totp/ProgressEye:admin?secret=JBSWY3DPEHPK3PXP",
            }),
            { status: 200 },
          ),
        );
      }
      if (String(url).includes("/platform/auth/2fa/enable")) {
        enableCalls += 1;
        if (enableCalls === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                accessToken: "t1",
                expiresIn: 900,
                tokenType: "Bearer",
                user: { id: "1", email: "a@b.c", firstName: null, lastName: null },
              }),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              accessToken: "t2",
              expiresIn: 900,
              tokenType: "Bearer",
              recoveryCodes: ["R1-A", "R2-B", "R3-C", "R4-D"],
              user: { id: "1", email: "a@b.c", firstName: null, lastName: null },
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    render(
      <React.StrictMode>
        <NextIntlClientProvider locale="en" messages={messages}>
          <PlatformAuthProvider>
            <PendingSeed scope={PlatformLoginResponseDtoScope.platform_2fa_setup_pending}>
              <PlatformTwoFactorForm />
            </PendingSeed>
          </PlatformAuthProvider>
        </NextIntlClientProvider>
      </React.StrictMode>,
    );

    await screen.findByRole("button", { name: "Retry setup" });
    expect(setupCalls).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Retry setup" }));
    expect(setupCalls).toBe(2);

    expect(await screen.findByDisplayValue("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    expect(screen.getByTestId("platform-2fa-countdown")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("6-digit authenticator code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));
    expect(
      await screen.findByText(
        "Two-factor setup could not confirm recovery codes. Retry to continue.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Enable two-factor authentication" }));
    expect(await screen.findByText("Save your platform recovery codes")).toBeInTheDocument();
    expect(screen.getByText("R1-A")).toBeInTheDocument();
  });

  it("attaches beforeunload warning, revokes Blob URL on timeout, handles clipboard rejection, and completes challenge lockout without Retry-After", async () => {
    const addListenerSpy = vi.spyOn(window, "addEventListener");
    const createUrlSpy = vi.fn().mockReturnValue("blob:mock-codes");
    const revokeUrlSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createUrlSpy,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeUrlSpy,
      configurable: true,
    });
    const onAck = vi.fn();

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error("Clipboard blocked")),
      },
    });

    vi.useFakeTimers();
    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformRecoveryCodesPanel recoveryCodes={["C1-1", "C2-2"]} onAcknowledge={onAck} />
      </NextIntlClientProvider>,
    );

    expect(addListenerSpy.mock.calls.some(([ev]) => ev === "beforeunload")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Download .txt" }));
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revokeUrlSpy).toHaveBeenCalledWith("blob:mock-codes");
    vi.useRealTimers();

    fireEvent.click(screen.getByRole("button", { name: "Copy codes" }));
    expect(
      await screen.findByText(
        "Unable to access clipboard. Save or download your recovery codes before continuing.",
      ),
    ).toBeInTheDocument();

    unmount();

    // Challenge mode 401 lockout renders errorInvalidCode and does not show Retry-After countdown
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ code: ErrorCode.UNAUTHORIZED }), {
        status: 401,
      }),
    );
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider>
          <PendingSeed scope={PlatformLoginResponseDtoScope.platform_2fa_pending}>
            <PlatformTwoFactorForm />
          </PendingSeed>
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );

    fireEvent.change(screen.getByLabelText("Authenticator or recovery code"), {
      target: { value: "R1-RECOVERY" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify & enter console" }));
    expect(
      await screen.findByText(
        "The verification code could not be accepted. Check your authenticator clock and retry.",
      ),
    ).toBeInTheDocument();
  });
});

describe("PlatformSchoolsWorkspace", () => {
  it("renders all 5 canonical features without webhookUrl/config UI and runs pessimistic confirm + revert on error", async () => {
    const onToggleFeature = vi
      .fn()
      .mockRejectedValueOnce(new ApiProblemError(404, { code: ErrorCode.NOT_FOUND }))
      .mockResolvedValueOnce({
        id: "t1",
        schoolId: SAMPLE_SCHOOL.id,
        featureKey: "biometric_attendance",
        isEnabled: true,
        config: null,
        updatedAt: "2026-12-19T12:00:00.000Z",
      });
    const onRefetchSchools = vi.fn().mockResolvedValue(undefined);
    const onReseedRoles = vi.fn().mockResolvedValue({
      success: true,
      schoolId: SAMPLE_SCHOOL.id,
      reseededRoles: 7,
    });
    const onInvitePrincipal = vi.fn().mockResolvedValue({
      email: "secret-principal@heritage.edu",
      message: "If eligible, an invitation has been dispatched.",
      expiresAt: "2026-12-26T00:00:00.000Z",
    });

    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformSchoolsWorkspace
          schools={[SAMPLE_SCHOOL]}
          total={1}
          page={1}
          limit={20}
          search=""
          onSearchChange={vi.fn()}
          onPageChange={vi.fn()}
          onProvisionSchool={vi.fn()}
          onToggleFeature={onToggleFeature}
          onInvitePrincipal={onInvitePrincipal}
          onReseedRoles={onReseedRoles}
          onRefetchSchools={onRefetchSchools}
        />
      </NextIntlClientProvider>,
    );

    expect(CANONICAL_PLATFORM_FEATURE_KEYS).toHaveLength(5);
    expect(screen.queryByLabelText(/webhook/i)).toBeNull();

    // Click switch -> opens confirm dialog naming feature & school
    const toggleBtn = screen.getByRole("switch", {
      name: "Biometric Attendance for Heritage Public Academy",
    });
    expect(toggleBtn).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggleBtn);
    expect(
      await screen.findByText("Enable Biometric Attendance for Heritage Public Academy?"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(onToggleFeature).toHaveBeenCalledTimes(1));
    // Pessimistic: error reverts / never flipped switch, refetch not called on failure
    expect(toggleBtn).toHaveAttribute("aria-checked", "false");
    expect(onRefetchSchools).not.toHaveBeenCalled();

    // Simulate mapped error surfaced via actionError prop
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformSchoolsWorkspace
          schools={[SAMPLE_SCHOOL]}
          total={1}
          page={1}
          limit={20}
          search=""
          actionError={mapPlatformApiError(new ApiProblemError(409, { code: ErrorCode.CONFLICT }))}
          onSearchChange={vi.fn()}
          onPageChange={vi.fn()}
          onProvisionSchool={vi.fn()}
          onToggleFeature={onToggleFeature}
          onInvitePrincipal={onInvitePrincipal}
          onReseedRoles={onReseedRoles}
          onRefetchSchools={onRefetchSchools}
        />
      </NextIntlClientProvider>,
    );
    expect(
      screen.getByText("A school with that slug already exists or could not be updated."),
    ).toBeInTheDocument();

    // Second toggle attempt succeeds -> refetches schools
    fireEvent.click(toggleBtn);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(onRefetchSchools).toHaveBeenCalledTimes(1));

    // Reseed roles confirm dialog names repair scope and uses dynamic reseededRoles count (7)
    fireEvent.click(screen.getByRole("button", { name: "Reseed roles" }));
    expect(
      await screen.findByText("Reseed built-in roles for Heritage Public Academy?"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reseed built-in roles" }));
    expect(
      await screen.findByText("Reseeded 7 built-in roles for Heritage Public Academy."),
    ).toBeInTheDocument();

    // Invite principal shows ONLY generic message + expiresAt, never echoing the email
    fireEvent.click(screen.getByRole("button", { name: "Invite principal" }));
    fireEvent.change(screen.getByLabelText("Principal email address"), {
      target: { value: "secret-principal@heritage.edu" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send principal invitation" }));
    expect(
      await screen.findByText("If eligible, an invitation has been dispatched."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret-principal@heritage\.edu/)).toBeNull();
  });

  it("renders access-denied view when FORBIDDEN_INSUFFICIENT_PERMISSIONS is raised", () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformSchoolsWorkspace
          schools={[]}
          total={0}
          page={1}
          limit={20}
          search=""
          accessDenied
          onSearchChange={vi.fn()}
          onPageChange={vi.fn()}
          onProvisionSchool={vi.fn()}
          onToggleFeature={vi.fn()}
          onInvitePrincipal={vi.fn()}
          onReseedRoles={vi.fn()}
          onRefetchSchools={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your account remains signed in, but lacks permission for this platform operation.",
      ),
    ).toBeInTheDocument();
  });

  it("renders login 429 cooldown, 2FA near-expiry and expired states, saving toggle, and 404 stale school not-found", () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider
          initialState={{
            status: "2fa_pending",
            pendingState: {
              kind: "platform_2fa_pending",
              temporaryToken: "tok",
              expiresIn: 35,
              expiresAtMs: Date.now() + 25_000,
            },
          }}
        >
          <PlatformLoginForm initialRateLimitSeconds={42} />
          <PlatformTwoFactorForm disableAutoRedirect />
          <PlatformTwoFactorForm disableAutoRedirect initialExpired />
          <PlatformSchoolsWorkspace
            schools={[SAMPLE_SCHOOL]}
            total={1}
            page={1}
            limit={20}
            search=""
            initialTogglingKey={`${SAMPLE_SCHOOL.id}:biometric_attendance`}
            actionError={mapPlatformApiError(
              new ApiProblemError(404, { code: ErrorCode.NOT_FOUND }),
            )}
            onSearchChange={vi.fn()}
            onPageChange={vi.fn()}
            onProvisionSchool={vi.fn()}
            onToggleFeature={vi.fn()}
            onInvitePrincipal={vi.fn()}
            onReseedRoles={vi.fn()}
            onRefetchSchools={vi.fn()}
          />
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );

    expect(screen.getByText("Too many attempts. Try again in 42s.")).toBeInTheDocument();
    expect(screen.getByTestId("platform-2fa-countdown")).toBeInTheDocument();
    expect(
      screen.getByText("Your 2FA verification window expired. Sign in again to continue."),
    ).toBeInTheDocument();
    expect(screen.getByText("Saving...")).toBeInTheDocument();
    expect(
      screen.getByText("That school is no longer available. Refresh the directory and try again."),
    ).toBeInTheDocument();
  });

  it("handles 400 VALIDATION_ERROR, 403 FORBIDDEN_INSUFFICIENT_PERMISSIONS, 500 retry, empty state copy, and non-truncated 44px feature rows", () => {
    const baseProps = {
      total: 1,
      page: 1,
      limit: 20,
      search: "",
      onSearchChange: vi.fn(),
      onPageChange: vi.fn(),
      onProvisionSchool: vi.fn(),
      onToggleFeature: vi.fn(),
      onInvitePrincipal: vi.fn(),
      onReseedRoles: vi.fn(),
      onRefetchSchools: vi.fn(),
    };

    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformSchoolsWorkspace
          {...baseProps}
          schools={[SAMPLE_SCHOOL]}
          actionError={mapPlatformApiError(
            new ApiProblemError(400, {
              code: ErrorCode.VALIDATION_ERROR,
              invalidParams: [
                { name: "featureKey", reason: "Unsupported feature toggle parameter." },
              ],
            }),
          )}
        />
      </NextIntlClientProvider>,
    );

    expect(
      screen.getByText(
        /Review the highlighted inputs and try again\. Unsupported feature toggle parameter\./,
      ),
    ).toBeInTheDocument();

    const labelEl = screen.getByText("Biometric Attendance");
    expect(labelEl.className).not.toContain("truncate");
    const switchEl = screen.getByRole("switch", {
      name: "Biometric Attendance for Heritage Public Academy",
    });
    expect(switchEl.className).toContain("h-11");
    expect(switchEl.className).toContain("min-w-11");

    // 500 retryable error
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformSchoolsWorkspace
          {...baseProps}
          schools={[SAMPLE_SCHOOL]}
          actionError={mapPlatformApiError(
            new ApiProblemError(500, { code: ErrorCode.INTERNAL_SERVER_ERROR }),
          )}
        />
      </NextIntlClientProvider>,
    );
    expect(
      screen.getByText("Unable to complete platform operation. Retry in a moment."),
    ).toBeInTheDocument();

    // 403 FORBIDDEN_INSUFFICIENT_PERMISSIONS -> access denied view
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformSchoolsWorkspace
          {...baseProps}
          schools={[SAMPLE_SCHOOL]}
          actionError={mapPlatformApiError(
            new ApiProblemError(403, { code: ErrorCode.FORBIDDEN_INSUFFICIENT_PERMISSIONS }),
          )}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();

    // Empty active schools copy
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformSchoolsWorkspace {...baseProps} schools={[]} total={0} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { name: "No active schools yet" })).toBeInTheDocument();
  });

  it("redirects missing or expired pending sessions to /platform/login and keeps preview-only props inert in production", async () => {
    routerReplace.mockClear();
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider>
          <PlatformFirstLoginForm />
          <PlatformTwoFactorForm />
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );
    await waitFor(() => {
      expect(routerReplace).toHaveBeenCalledWith("/platform/login");
      expect(routerReplace).toHaveBeenCalledTimes(2);
    });

    // Expired pending token triggers redirect to /platform/login without preview props
    routerReplace.mockClear();
    vi.useFakeTimers();
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider
          initialState={{
            status: "2fa_pending",
            pendingState: {
              kind: "platform_2fa_pending",
              temporaryToken: "expiring-token",
              expiresIn: 12,
              expiresAtMs: now + 2_000,
            },
          }}
        >
          <PlatformTwoFactorForm />
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );
    expect(routerReplace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(routerReplace).toHaveBeenCalledWith("/platform/login");
    vi.useRealTimers();

    // In production mode, disableAutoRedirect & initialExpired are inert
    vi.stubEnv("NODE_ENV", "production");
    try {
      routerReplace.mockClear();
      render(
        <NextIntlClientProvider locale="en" messages={messages}>
          <PlatformAuthProvider>
            <PlatformFirstLoginForm disableAutoRedirect />
            <PlatformTwoFactorForm disableAutoRedirect initialExpired />
          </PlatformAuthProvider>
        </NextIntlClientProvider>,
      );
      await waitFor(() => {
        expect(routerReplace).toHaveBeenCalledWith("/platform/login");
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("preserves provision form draft in memory across same-tab session expiry and re-login, and clears on reload", () => {
    function DraftWorkspaceHarness() {
      const { provisionDraft, setProvisionDraft, expirePlatformSession, completePlatform2Fa } =
        usePlatformAuth();
      return (
        <div>
          <button type="button" onClick={() => expirePlatformSession("Session expired notice")}>
            trigger-expiry
          </button>
          <button
            type="button"
            onClick={() =>
              completePlatform2Fa({
                accessToken: "fresh-platform-jwt",
                expiresIn: 900,
                tokenType: "Bearer",
                user: {
                  id: "ops-1",
                  email: "ops@progresseye.internal",
                  firstName: "Vikram",
                  lastName: "Rao",
                },
              })
            }
          >
            relogin-same-tab
          </button>
          <PlatformSchoolsWorkspace
            schools={[SAMPLE_SCHOOL]}
            total={1}
            page={1}
            limit={20}
            search=""
            provisionDraft={provisionDraft}
            onProvisionDraftChange={setProvisionDraft}
            onSearchChange={vi.fn()}
            onPageChange={vi.fn()}
            onProvisionSchool={vi.fn()}
            onToggleFeature={vi.fn()}
            onInvitePrincipal={vi.fn()}
            onReseedRoles={vi.fn()}
            onRefetchSchools={vi.fn()}
          />
        </div>
      );
    }

    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider>
          <DraftWorkspaceHarness />
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Provision school" }));
    fireEvent.change(screen.getByLabelText("School name"), {
      target: { value: "Greenwood Public" },
    });
    fireEvent.change(screen.getByLabelText("School slug"), {
      target: { value: "greenwood-public" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "trigger-expiry" }));
    fireEvent.click(screen.getByRole("button", { name: "relogin-same-tab" }));

    expect(
      screen.getByText(
        "Unsaved school provisioning values were kept after session expiry so you can finish submitting.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Provision school" }));
    expect((screen.getByLabelText("School name") as HTMLInputElement).value).toBe(
      "Greenwood Public",
    );
    expect((screen.getByLabelText("School slug") as HTMLInputElement).value).toBe(
      "greenwood-public",
    );

    // Reload mounts a fresh PlatformAuthProvider with no persistence -> empty draft
    unmount();
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider>
          <DraftWorkspaceHarness />
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );
    expect(
      screen.queryByText(
        "Unsaved school provisioning values were kept after session expiry so you can finish submitting.",
      ),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Provision school" }));
    expect((screen.getByLabelText("School name") as HTMLInputElement).value).toBe("");
  });
});
