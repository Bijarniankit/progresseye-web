import enMessages from "@messages/en.json";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/app/app-shell";
import { APP_NAV_ITEMS, SIDEBAR_COLLAPSED_COOKIE } from "@/lib/navigation/nav-registry";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

describe("AppShell", () => {
  beforeEach(() => {
    document.cookie = `${SIDEBAR_COLLAPSED_COOKIE}=; Path=/; Max-Age=0`;
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("renders school slug header, empty notifications, user menu with roles, theme toggle, and logout-everywhere confirm dialog", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_HI_LOCALE", "");
    const onLogout = vi.fn();
    const onLogoutAll = vi.fn();

    render(
      <ThemeProvider attribute="class" defaultTheme="light">
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <AppShell
            navItems={APP_NAV_ITEMS}
            pageTitle="Dashboard"
            schoolSlug="heritage-academy"
            user={{
              email: "principal@heritage.edu",
              firstName: "Pat",
              lastName: "Principal",
              roles: ["principal"],
            }}
            onLogout={onLogout}
            onLogoutAll={onLogoutAll}
          >
            <div>Body</div>
          </AppShell>
        </NextIntlClientProvider>
      </ThemeProvider>,
    );

    expect(screen.getByText("heritage-academy")).toBeDefined();

    // Notifications popover (empty)
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("No notifications yet.")).toBeDefined();

    // Collapse sidebar writes non-sensitive preference cookie
    fireEvent.click(screen.getByRole("button", { name: "Collapse rail" }));
    expect(document.cookie).toContain(`${SIDEBAR_COLLAPSED_COOKIE}=true`);

    // User menu shows name, email, roles, theme toggle, and hides language toggle when disabled
    fireEvent.click(screen.getByRole("button", { name: /User menu/i }));
    expect(screen.getAllByText("Pat Principal").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("principal@heritage.edu")).toBeDefined();
    expect(screen.getByText("principal")).toBeDefined();
    expect(screen.queryByRole("menuitem", { name: /Language/i })).toBeNull();

    // Sign out everywhere opens confirmation dialog before calling onLogoutAll
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out everywhere" }));
    expect(onLogoutAll).not.toHaveBeenCalled();
    expect(screen.getByText("Sign out of all active sessions?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onLogoutAll).toHaveBeenCalledTimes(1);
  });
});
