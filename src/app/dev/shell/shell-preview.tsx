"use client";

import {
  Bell,
  ChevronRight,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
} from "lucide-react";
import { useTheme } from "next-themes";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface PreviewNavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
}

const PREVIEW_NAV_ITEMS: PreviewNavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "#dashboard",
    icon: LayoutDashboard,
    active: true,
  },
  {
    id: "security",
    label: "Security Settings",
    href: "#security",
    icon: ShieldCheck,
  },
];

export function ShellPreview() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [locale, setLocale] = React.useState<"en" | "hi">("en");
  const [bellOpen, setBellOpen] = React.useState(false);
  const [userMenuOpen, setUserMenuOpen] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";

  const renderNavList = (isCollapsed: boolean, onSelect?: () => void) => (
    <nav aria-label="Workspace navigation" className="flex-1 space-y-1 px-3 py-4">
      {PREVIEW_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <a
            key={item.id}
            href={item.href}
            onClick={(e) => {
              e.preventDefault();
              onSelect?.();
            }}
            title={isCollapsed ? item.label : undefined}
            aria-label={item.label}
            aria-current={item.active ? "page" : undefined}
            className={cn(
              "flex min-h-10 items-center gap-3 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium transition-colors",
              item.active
                ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)] shadow-[var(--shadow-e1)]"
                : "text-[var(--color-text-muted)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-text)]",
              isCollapsed && "justify-center px-2",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span className="truncate">{item.label}</span>}
          </a>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-[var(--color-surface)] text-[var(--color-text)] flex">
      {/* Desktop Sidebar (256px expanded / 64px collapsed rail) */}
      <aside
        aria-label="Primary sidebar"
        className={cn(
          "hidden md:flex flex-col shrink-0 border-r border-[var(--color-border)] bg-[var(--color-surface-card)] transition-[width] duration-200",
          collapsed ? "w-16" : "w-64",
        )}
      >
        <div
          className={cn(
            "flex h-14 items-center border-b border-[var(--color-border)] px-3",
            collapsed ? "justify-center" : "justify-between px-4",
          )}
        >
          {!collapsed && (
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] text-[var(--color-brand-foreground)] text-xs font-bold">
                PE
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-[var(--color-text)]">
                  ProgressEye
                </p>
                <p className="truncate text-[11px] text-[var(--color-text-muted)]">
                  Heritage Academy
                </p>
              </div>
            </div>
          )}
          {collapsed && (
            <div className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] text-[var(--color-brand-foreground)] text-xs font-bold">
              PE
            </div>
          )}
        </div>

        {renderNavList(collapsed)}

        <div className="border-t border-[var(--color-border)] p-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn("w-full justify-start gap-2", collapsed && "justify-center px-0")}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
                <span>Collapse rail</span>
              </>
            )}
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Bar (56px / h-14) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 sm:gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface-card)]/95 px-3 sm:px-6 backdrop-blur-sm">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Mobile Drawer Trigger */}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="md:hidden h-10 w-10"
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-64 p-0 bg-[var(--color-surface-card)] border-r border-[var(--color-border)]"
              >
                <SheetHeader className="h-14 flex-row items-center gap-2 border-b border-[var(--color-border)] px-4">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] text-[var(--color-brand-foreground)] text-xs font-bold">
                    PE
                  </div>
                  <SheetTitle className="font-display text-sm font-bold text-[var(--color-text)]">
                    ProgressEye
                  </SheetTitle>
                </SheetHeader>
                {renderNavList(false, () => setMobileOpen(false))}
              </SheetContent>
            </Sheet>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="hidden sm:inline text-[var(--color-text-muted)] truncate">
                Workspace
              </span>
              <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-[var(--color-text-muted)] shrink-0" />
              <span className="font-medium text-[var(--color-text)] truncate">Dashboard</span>
            </nav>
          </div>

          {/* Right Controls: Language, Theme, Notification Bell (TODO-REAL-DATA), User Menu */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLocale((prev) => (prev === "en" ? "hi" : "en"))}
              aria-label="Switch language"
              className="h-9 gap-1.5 px-2.5 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            >
              <Globe className="h-4 w-4" />
              <span>{locale === "en" ? "EN" : "हिं"}</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              className="h-9 w-9 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {/* TODO-REAL-DATA: Wire notification feed when notifications API ships */}
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setBellOpen((prev) => !prev);
                  setUserMenuOpen(false);
                }}
                aria-label="Notifications"
                aria-expanded={bellOpen}
                className="h-9 w-9 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                <Bell className="h-4 w-4" />
              </Button>
              {bellOpen && (
                <div
                  role="dialog"
                  aria-label="Notifications"
                  className="absolute right-0 mt-2 w-64 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-4 shadow-[var(--shadow-e2)]"
                >
                  <p className="text-xs font-semibold text-[var(--color-text)]">Notifications</p>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                    No notifications yet.
                  </p>
                </div>
              )}
            </div>

            {/* User Menu */}
            <div className="relative">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setUserMenuOpen((prev) => !prev);
                  setBellOpen(false);
                }}
                aria-expanded={userMenuOpen}
                className="h-9 gap-2 px-2.5 border-[var(--color-border)] bg-[var(--color-surface)]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-brand)] text-[var(--color-brand-foreground)] text-xs font-semibold">
                  P
                </span>
                <span className="hidden sm:inline text-xs font-medium text-[var(--color-text)]">
                  Principal
                </span>
              </Button>
              {userMenuOpen && (
                <div
                  role="menu"
                  aria-label="User menu"
                  className="absolute right-0 mt-2 w-56 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-1.5 shadow-[var(--shadow-e2)]"
                >
                  <div className="px-2.5 py-2 border-b border-[var(--color-border)]">
                    <p className="text-xs font-semibold text-[var(--color-text)]">Pat Principal</p>
                    <p className="text-[11px] text-[var(--color-text-muted)] truncate">
                      principal@heritage.edu
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setUserMenuOpen(false)}
                    className="mt-1 flex w-full items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-subtle)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-xs text-[var(--color-danger)] hover:bg-[var(--color-surface-subtle)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out everywhere</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6">
            {/* Page Header + Preview Controls */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-card)] px-3 py-1 text-xs font-medium text-[var(--color-text-muted)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--color-brand)]" />
                  <span>Workspace Shell Preview</span>
                </div>
                <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--color-text)]">
                  Welcome back, Pat
                </h1>
                <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                  Your school workspace is ready. Modules appear automatically as your permissions
                  and features are enabled.
                </p>
              </div>
            </div>

            {/* Calm Editorial Empty-State Card */}
            <section
              aria-label="Workspace overview"
              className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-6 sm:p-8 shadow-[var(--shadow-e1)]"
            >
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)]">
                  <UserCheck className="h-4 w-4 text-[var(--color-brand)]" />
                  <span>Two-factor protection active</span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[var(--color-text)]">
                  No workspace modules configured yet
                </h2>
                <p className="text-sm leading-relaxed text-[var(--color-text-muted)]">
                  Phase 14b establishes your authenticated shell and personal security controls.
                  Role management, student rosters, and academic workflows will appear here in
                  upcoming phases without changing your navigation structure.
                </p>
                <div className="pt-2 flex flex-wrap gap-3">
                  <Button type="button" size="sm">
                    Review security settings
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCollapsed((prev) => !prev)}
                    className="hidden md:inline-flex"
                  >
                    {collapsed ? "Preview expanded sidebar" : "Preview collapsed rail"}
                  </Button>
                </div>
              </div>
            </section>

            {/* Permission-Scoped Placeholder Cards (TODO-REAL-DATA) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                  Access &amp; Security
                </p>
                <p className="mt-2 font-display text-base font-semibold text-[var(--color-text)]">
                  Sessions &amp; 2FA
                </p>
                <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                  Manage active sessions, password updates, and recovery codes.
                </p>
              </div>

              <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                  Roles &amp; Directory
                </p>
                <p className="mt-2 font-display text-base font-semibold text-[var(--color-text)]">
                  Coming in Phase 14c
                </p>
                <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                  Permission-gated role designer and staff onboarding directory.
                </p>
              </div>

              <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-card)] p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                  Academics &amp; Operations
                </p>
                <p className="mt-2 font-display text-base font-semibold text-[var(--color-text)]">
                  Awaiting module activation
                </p>
                <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                  Enabled school features will surface quick actions here.
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
