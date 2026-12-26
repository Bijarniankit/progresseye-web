import enMessages from "@messages/en.json";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/app/app-shell";
import { APP_NAV_ITEMS, SIDEBAR_COLLAPSED_COOKIE } from "@/lib/navigation/nav-registry";

let mockedPathname = "/dashboard";
vi.mock("next/navigation", () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

function renderShell(overrides?: Partial<React.ComponentProps<typeof AppShell>>) {
  return render(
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
          onLogout={vi.fn()}
          onLogoutAll={vi.fn()}
          {...overrides}
        >
          <div>Body</div>
        </AppShell>
      </NextIntlClientProvider>
    </ThemeProvider>,
  );
}

describe("AppShell", () => {
  beforeEach(() => {
    mockedPathname = "/dashboard";
    document.cookie = `${SIDEBAR_COLLAPSED_COOKIE}=; Path=/; Max-Age=0`;
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("renders responsive breakpoint classes (<1024 drawer, 1024-1279 rail, >=1280 expanded) and persists pe_sidebar_collapsed cookie", () => {
    renderShell();
    const sidebar = screen.getByLabelText("Primary sidebar");
    expect(sidebar.className).toContain("hidden lg:flex");
    expect(sidebar.className).toContain("lg:w-16 xl:w-64");

    fireEvent.click(screen.getByRole("button", { name: "Collapse rail" }));
    expect(document.cookie).toContain(`${SIDEBAR_COLLAPSED_COOKIE}=true`);
    expect(document.cookie).not.toContain("Bearer");
    expect(sidebar.className).toContain("lg:w-16");
  });

  it('sets aria-current="page" and active brand styling in sidebar, rail, and mobile drawer', () => {
    renderShell({ activeHref: "/dashboard" });
    const dashboardLink = screen.getByRole("link", { name: "Dashboard" });
    expect(dashboardLink.getAttribute("aria-current")).toBe("page");
    expect(dashboardLink.className).toContain("bg-[var(--color-brand)]");

    // Collapsed rail keeps aria-current="page" and active styling
    fireEvent.click(screen.getByRole("button", { name: "Collapse rail" }));
    expect(screen.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe(
      "page",
    );

    // Mobile drawer also marks active item
    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.getByRole("dialog")).toBeDefined();
    const drawerLink = screen.getByRole("link", { name: "Dashboard" });
    expect(drawerLink.getAttribute("aria-current")).toBe("page");
    expect(drawerLink.className).toContain("bg-[var(--color-brand)]");
  });

  it("renders school slug header, empty notifications popover, and user menu with roles while hiding language toggle", () => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_HI_LOCALE", "");
    renderShell();

    expect(screen.getByText("heritage-academy")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("No notifications yet.")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Pat Principal\s*\(User menu\)/i }));
    expect(screen.getAllByText("Pat Principal").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("principal@heritage.edu")).toBeDefined();
    expect(screen.getByText("principal")).toBeDefined();
    expect(screen.queryByRole("menuitem", { name: /Language/i })).toBeNull();
  });

  it("requires confirmation dialog naming consequence before calling onLogoutAll", () => {
    const onLogoutAll = vi.fn();
    renderShell({ onLogoutAll });

    fireEvent.click(screen.getByRole("button", { name: /User menu/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out everywhere" }));
    expect(onLogoutAll).not.toHaveBeenCalled();
    expect(screen.getByText("Sign out of all active sessions?")).toBeDefined();
    expect(
      screen.getByText(/immediately end your current session and every other signed-in device/i),
    ).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onLogoutAll).toHaveBeenCalledTimes(1);
  });
});
