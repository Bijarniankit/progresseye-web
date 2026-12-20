import messages from "@messages/en.json";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getInMemoryPlatformToken, setInMemoryPlatformToken } from "@/lib/api/client";
import { PlatformLoginResponseDtoScope } from "@/lib/api/generated/model";
import {
  computeEffectiveExpiryMs,
  PlatformAuthProvider,
  TOKEN_SKEW_BUFFER_MS,
  useExpiryCountdown,
  usePlatformAuth,
} from "@/lib/platform/platform-auth-context";

function AuthProbe() {
  const ctx = usePlatformAuth();
  return (
    <div>
      <span data-testid="status">{ctx.status}</span>
      <span data-testid="notice">{ctx.authNotice ?? ""}</span>
      <span data-testid="draft-name">{ctx.provisionDraft?.name ?? ""}</span>
      <span data-testid="draft-slug">{ctx.provisionDraft?.slug ?? ""}</span>
      <span data-testid="pending-kind">{ctx.pendingState?.kind ?? ""}</span>
      <button
        type="button"
        onClick={() =>
          ctx.setProvisionDraft({
            name: "Riverdale Academy",
            slug: "riverdale-academy",
            planSlug: "starter",
          })
        }
      >
        save-draft
      </button>
      <button type="button" onClick={() => ctx.expirePlatformSession("Session expired notice")}>
        expire
      </button>
      <button type="button" onClick={() => ctx.signOutPlatform()}>
        signout
      </button>
      <button
        type="button"
        onClick={() =>
          ctx.applyPlatformLoginResponse({
            mustChangePassword: true,
            requires2Fa: true,
            scope: PlatformLoginResponseDtoScope.platform_pwd_change_pending,
            temporaryToken: "tmp-pwd-token",
            expiresIn: 900,
          })
        }
      >
        login-pwd
      </button>
      <button
        type="button"
        onClick={() =>
          ctx.completePlatform2Fa({
            accessToken: "platform-access-jwt",
            expiresIn: 900,
            tokenType: "Bearer",
            user: {
              id: "admin-1",
              email: "ops@progresseye.internal",
              firstName: "Vikram",
              lastName: "Rao",
            },
          })
        }
      >
        complete-2fa
      </button>
    </div>
  );
}

function CountdownProbe({
  expiresAtMs,
  onExpired,
}: {
  expiresAtMs: number;
  onExpired: () => void;
}) {
  const { secondsRemaining } = useExpiryCountdown(expiresAtMs, onExpired);
  return <span data-testid="seconds">{secondsRemaining}</span>;
}

describe("PlatformAuthProvider", () => {
  beforeEach(() => {
    setInMemoryPlatformToken(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    setInMemoryPlatformToken(null);
  });

  it("computes effective token expiry 10 seconds early to absorb clock skew", () => {
    const receivedAt = 1_700_000_000_000;
    expect(TOKEN_SKEW_BUFFER_MS).toBe(10_000);
    expect(computeEffectiveExpiryMs(300, receivedAt)).toBe(receivedAt + 290_000);
    expect(computeEffectiveExpiryMs(900, receivedAt)).toBe(receivedAt + 890_000);
    expect(computeEffectiveExpiryMs(5, receivedAt)).toBe(receivedAt);
  });

  it("triggers expiry callback early when countdown reaches adjusted expiry", () => {
    vi.useFakeTimers();
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);
    const onExpired = vi.fn();
    const effectiveExpiry = computeEffectiveExpiryMs(15, now); // 5 seconds remaining

    render(<CountdownProbe expiresAtMs={effectiveExpiry} onExpired={onExpired} />);
    expect(screen.getByTestId("seconds").textContent).toBe("5");
    expect(onExpired).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("preserves non-sensitive provisionDraft across same-tab session expiry and re-login, and clears on reload or explicit sign-out", () => {
    const storageSpySet = vi.spyOn(Storage.prototype, "setItem");

    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider>
          <AuthProbe />
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );

    fireEvent.click(screen.getByText("complete-2fa"));
    expect(screen.getByTestId("status").textContent).toBe("authenticated");
    expect(getInMemoryPlatformToken()).toBe("platform-access-jwt");

    fireEvent.click(screen.getByText("save-draft"));
    expect(screen.getByTestId("draft-name").textContent).toBe("Riverdale Academy");

    // Token expires without page reload -> draft stays alive in provider memory
    fireEvent.click(screen.getByText("expire"));
    expect(screen.getByTestId("status").textContent).toBe("unauthenticated");
    expect(getInMemoryPlatformToken()).toBeNull();
    expect(screen.getByTestId("notice").textContent).toBe("Session expired notice");
    expect(screen.getByTestId("draft-name").textContent).toBe("Riverdale Academy");
    expect(screen.getByTestId("draft-slug").textContent).toBe("riverdale-academy");

    // Re-login in same tab keeps draft intact
    fireEvent.click(screen.getByText("login-pwd"));
    expect(screen.getByTestId("pending-kind").textContent).toBe("platform_pwd_change_pending");
    fireEvent.click(screen.getByText("complete-2fa"));
    expect(screen.getByTestId("status").textContent).toBe("authenticated");
    expect(screen.getByTestId("draft-name").textContent).toBe("Riverdale Academy");

    // Explicit sign-out clears provisionDraft
    fireEvent.click(screen.getByText("signout"));
    expect(screen.getByTestId("draft-name").textContent).toBe("");
    expect(storageSpySet).not.toHaveBeenCalled();

    // Unmount + remount simulates full reload -> fresh empty state
    unmount();
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PlatformAuthProvider>
          <AuthProbe />
        </PlatformAuthProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId("status").textContent).toBe("unauthenticated");
    expect(screen.getByTestId("draft-name").textContent).toBe("");
  });
});
