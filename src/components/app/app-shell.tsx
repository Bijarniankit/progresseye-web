"use client";

import {
  AlertCircle,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Globe,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sun,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import * as React from "react";
import { useUnsavedChanges } from "@/components/app/unsaved-changes-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  type AppNavItem,
  isHiLocaleEnabled,
  readSidebarCollapsedPreference,
  writeSidebarCollapsedPreference,
} from "@/lib/navigation/nav-registry";
import { cn } from "@/lib/utils";

export interface AppShellUser {
  email: string;
  firstName?: string;
  lastName?: string;
  roles: string[];
}

export interface AppShellProps {
  children: React.ReactNode;
  navItems: readonly AppNavItem[];
  pageTitle: string;
  mobilePageTitle?: string;
  schoolSlug?: string | null;
  user: AppShellUser;
  permissionsError?: string | null;
  onRetryPermissions?: () => void;
  onLogout: () => void | Promise<void>;
  onLogoutAll: () => void | Promise<void>;
  disableNavigation?: boolean;
  activeHref?: string;
  locale?: "en" | "hi";
  onToggleLocale?: () => void;
  yearSwitcher?: {
    years: ReadonlyArray<{ id: string; name: string; isCurrent: boolean }>;
    selectedYearId: string | null;
    onSelectYear: (yearId: string) => void;
  } | null;
}

function formatMobileYearLabel(name: string): string {
  const match = name.match(/\b(\d{4})-(\d{2,4})\b/);
  if (match?.[1] && match?.[2]) {
    const startShort = match[1].slice(-2);
    const endShort = match[2].slice(-2);
    return `${startShort}-${endShort}`;
  }
  return name;
}

const ICON_MAP = {
  dashboard: LayoutDashboard,
  calendar: Calendar,
  classes: Layers,
  subjects: BookOpen,
  timetable: CalendarDays,
  attendance: ClipboardCheck,
  assessment: Award,
  staff: Users,
  students: GraduationCap,
  requests: UserPlus,
  import: Upload,
  linkChild: Link2,
  roles: KeyRound,
  security: ShieldCheck,
} as const;

export function AppShell({
  children,
  navItems,
  pageTitle,
  mobilePageTitle,
  schoolSlug,
  user,
  permissionsError,
  onRetryPermissions,
  onLogout,
  onLogoutAll,
  disableNavigation = false,
  activeHref,
  locale = "en",
  onToggleLocale,
  yearSwitcher,
}: AppShellProps) {
  const t = useTranslations("app.shell");
  const pathname = usePathname();
  const router = useRouter();
  const { hasUnsavedChanges, requestLeave } = useUnsavedChanges();
  const activePath = activeHref ?? pathname;
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  const [collapsedOverride, setCollapsedOverride] = React.useState<boolean | null>(null);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [bellOpen, setBellOpen] = React.useState(false);
  const [isNarrowMobile, setIsNarrowMobile] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsNarrowMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const [userMenuOpen, setUserMenuOpen] = React.useState(false);
  const [logoutAllConfirmOpen, setLogoutAllConfirmOpen] = React.useState(false);
  const [loggingOutAll, setLoggingOutAll] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    setCollapsedOverride(readSidebarCollapsedPreference());
  }, []);

  const isDark = mounted && resolvedTheme === "dark";
  const showHiToggle = isHiLocaleEnabled();

  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  const displayName = fullName || user.email;
  const avatarInitial = (displayName[0] ?? "U").toUpperCase();
  const rolesDisplay = user.roles.length > 0 ? user.roles.join(", ") : null;
  const schoolDisplay = schoolSlug?.trim() || t("defaultSchoolLabel");

  const handleToggleSidebar = () => {
    const currentlyCollapsed =
      collapsedOverride !== null
        ? collapsedOverride
        : typeof window !== "undefined" && window.innerWidth < 1280;
    const next = !currentlyCollapsed;
    setCollapsedOverride(next);
    writeSidebarCollapsedPreference(next);
  };

  const sidebarWidthClass =
    collapsedOverride === null ? "lg:w-16 xl:w-64" : collapsedOverride ? "lg:w-16" : "lg:w-64";

  const labelVisibilityClass =
    collapsedOverride === null ? "hidden xl:inline" : collapsedOverride ? "hidden" : "inline";

  const headerVisibilityClass =
    collapsedOverride === null ? "hidden xl:block" : collapsedOverride ? "hidden" : "block";

  const logoWrapClass =
    collapsedOverride === null
      ? "justify-center xl:justify-between xl:px-4"
      : collapsedOverride
        ? "justify-center"
        : "justify-between px-4";

  const renderNavItems = (inDrawer: boolean) => (
    <TooltipProvider delayDuration={150}>
      <nav aria-label={t("navLabel")} className="flex-1 space-y-1 px-2.5 py-4">
        {navItems.map((item) => {
          const Icon = ICON_MAP[item.icon];
          const label = t(item.labelKey);
          const isActive =
            activePath === item.href ||
            (item.href !== "/dashboard" && activePath?.startsWith(item.href));

          const linkEl = (
            <Link
              key={item.id}
              href={disableNavigation ? "#" : item.href}
              onClick={(e) => {
                if (disableNavigation) {
                  e.preventDefault();
                  return;
                }
                if (hasUnsavedChanges) {
                  e.preventDefault();
                  requestLeave(() => {
                    if (inDrawer) setMobileOpen(false);
                    router.push(item.href);
                  });
                  return;
                }
                if (inDrawer) setMobileOpen(false);
              }}
              aria-label={label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface-card)]",
                isActive
                  ? "bg-[var(--color-brand)] text-[var(--color-brand-foreground)] shadow-[var(--shadow-e1)]"
                  : "text-[var(--color-text-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-text)]",
                !inDrawer && collapsedOverride === true && "justify-center px-2",
                !inDrawer &&
                  collapsedOverride === null &&
                  "justify-center xl:justify-start xl:px-3",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className={cn("truncate", inDrawer ? "inline" : labelVisibilityClass)}>
                {label}
              </span>
            </Link>
          );

          if (inDrawer) {
            return linkEl;
          }

          return (
            <Tooltip key={item.id}>
              <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
              <TooltipContent
                side="right"
                className={cn(
                  collapsedOverride === false && "hidden",
                  collapsedOverride === null && "xl:hidden",
                )}
              >
                {label}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    </TooltipProvider>
  );

  return (
    <div className="min-h-dvh bg-[var(--color-surface)] text-[var(--color-text)] flex">
      {/* Desktop & Tablet Sidebar: <1024px drawer only; 1024-1279px 64px rail default; >=1280px 256px expanded default */}
      <aside
        aria-label={t("sidebarLabel")}
        className={cn(
          "hidden lg:flex flex-col shrink-0 border-r border-[var(--color-border)] bg-[var(--color-surface-card)] transition-[width] duration-200 print:hidden",
          sidebarWidthClass,
        )}
      >
        <div
          className={cn(
            "flex h-14 items-center border-b border-[var(--color-border)] px-3",
            logoWrapClass,
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] text-[var(--color-brand-foreground)] text-xs font-bold">
              PE
            </div>
            <div className={cn("min-w-0", headerVisibilityClass)}>
              <p className="truncate font-display text-sm font-bold text-[var(--color-text)]">
                {t("brandName")}
              </p>
              <p className="truncate text-[11px] text-[var(--color-text-muted)]">{schoolDisplay}</p>
            </div>
          </div>
        </div>

        {renderNavItems(false)}

        <div className="border-t border-[var(--color-border)] p-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleToggleSidebar}
            aria-label={collapsedOverride ? t("expandSidebar") : t("collapseRail")}
            className={cn(
              "w-full min-h-11 gap-2",
              collapsedOverride === null
                ? "justify-center px-0 xl:justify-start xl:px-3"
                : collapsedOverride
                  ? "justify-center px-0"
                  : "justify-start px-3",
            )}
          >
            {collapsedOverride === true ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" />
                <span className={labelVisibilityClass}>{t("collapseRail")}</span>
              </>
            )}
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-1 sm:gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface-card)]/95 px-2 sm:px-6 backdrop-blur-sm print:hidden">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {/* Drawer Trigger (< 1024px) */}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="lg:hidden min-h-11 min-w-11"
                  aria-label={t("openMenu")}
                >
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-64 p-0 bg-[var(--color-surface-card)] border-r border-[var(--color-border)] flex flex-col"
              >
                <SheetHeader className="h-14 flex-row items-center gap-2.5 border-b border-[var(--color-border)] px-4">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] text-[var(--color-brand-foreground)] text-xs font-bold">
                    PE
                  </div>
                  <div className="min-w-0 text-left">
                    <SheetTitle className="font-display text-sm font-bold text-[var(--color-text)] truncate">
                      {t("brandName")}
                    </SheetTitle>
                    <p className="truncate text-[11px] text-[var(--color-text-muted)]">
                      {schoolDisplay}
                    </p>
                  </div>
                </SheetHeader>
                {renderNavItems(true)}
              </SheetContent>
            </Sheet>

            {/* Breadcrumbs on >=640px, current page title only on <640px */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="hidden sm:inline text-[var(--color-text-muted)] truncate">
                {t("workspaceLabel")}
              </span>
              <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-[var(--color-text-muted)] shrink-0" />
              <h1 className="font-medium text-sm sm:text-base text-[var(--color-text)] whitespace-nowrap truncate">
                {isNarrowMobile ? (mobilePageTitle ?? pageTitle) : pageTitle}
              </h1>
            </nav>
          </div>

          {/* Right Controls: Year Switcher + Notification Bell + User Menu (>= 44x44 targets) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {yearSwitcher && yearSwitcher.years.length > 0 && (
              <select
                aria-label={t("academicYearLabel")}
                value={yearSwitcher.selectedYearId ?? ""}
                onChange={(e) => {
                  const nextYearId = e.target.value;
                  requestLeave(() => yearSwitcher.onSelectYear(nextYearId));
                }}
                className="min-h-11 max-w-[84px] sm:max-w-[180px] rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-1.5 sm:px-2 text-xs font-medium text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]"
              >
                {yearSwitcher.years.map((y) => (
                  <option
                    key={y.id}
                    value={y.id}
                    aria-label={y.isCurrent ? `${y.name} (${t("activeYearShort")})` : y.name}
                  >
                    {isNarrowMobile
                      ? formatMobileYearLabel(y.name)
                      : y.isCurrent
                        ? `${y.name} (${t("activeYearShort")})`
                        : y.name}
                  </option>
                ))}
              </select>
            )}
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
                aria-label={t("notificationsLabel")}
                aria-expanded={bellOpen}
                className="min-h-11 min-w-11 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                <Bell className="h-4 w-4" />
              </Button>
              {bellOpen && (
                <div
                  role="dialog"
                  aria-label={t("notificationsLabel")}
                  className="absolute right-0 mt-2 w-64 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-popover)] p-4 shadow-[var(--shadow-e2)]"
                >
                  <p className="text-xs font-semibold text-[var(--color-text)]">
                    {t("notificationsLabel")}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                    {t("notificationsEmpty")}
                  </p>
                </div>
              )}
            </div>

            {/* User Menu Trigger (Raised surface token for contrast in dark & light mode) */}
            <div className="relative">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setUserMenuOpen((prev) => !prev);
                  setBellOpen(false);
                }}
                aria-expanded={userMenuOpen}
                className="min-h-11 min-w-11 gap-2 px-2.5 border-[var(--color-border)] bg-[var(--color-surface-raised)] text-[var(--color-text)] hover:bg-[var(--color-surface-subtle)]"
              >
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brand)] text-[var(--color-brand-foreground)] text-xs font-semibold"
                >
                  {avatarInitial}
                </span>
                <span className="sr-only sm:not-sr-only max-w-[140px] truncate text-xs font-medium text-[var(--color-text)]">
                  {displayName}
                </span>{" "}
                <span className="sr-only">({t("userMenuLabel")})</span>
              </Button>
              {userMenuOpen && (
                <div
                  role="menu"
                  aria-label={t("userMenuLabel")}
                  className="absolute right-0 mt-2 w-64 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-popover)] p-1.5 shadow-[var(--shadow-e2)]"
                >
                  <div className="px-2.5 py-2 border-b border-[var(--color-border)]">
                    <p className="text-xs font-semibold text-[var(--color-text)] truncate">
                      {displayName}
                    </p>
                    {fullName && (
                      <p className="text-[11px] text-[var(--color-text-muted)] truncate">
                        {user.email}
                      </p>
                    )}
                    {rolesDisplay && (
                      <p className="mt-0.5 text-[11px] font-medium text-[var(--color-text-muted)] truncate">
                        {rolesDisplay}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setTheme(isDark ? "light" : "dark")}
                    className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]"
                  >
                    {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                    <span>{isDark ? t("switchToLight") : t("switchToDark")}</span>
                  </button>

                  {showHiToggle && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => onToggleLocale?.()}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]"
                    >
                      <span className="flex items-center gap-2">
                        <Globe className="h-3.5 w-3.5" />
                        <span>{t("languageLabel")}</span>
                      </span>
                      <span className="font-medium text-[var(--color-text-muted)]">
                        {locale === "en" ? "EN" : "HI"}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false);
                      void onLogout();
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t("signOut")}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setLogoutAllConfirmOpen(true);
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-xs font-medium text-[var(--color-danger-text)] hover:bg-[var(--color-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-border-focus)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t("signOutEverywhere")}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {permissionsError && (
          <div
            role="alert"
            className="border-b border-[var(--color-border)] bg-[var(--color-surface-raised)] px-4 py-2.5 text-xs text-[var(--color-text)] flex items-center justify-between gap-3"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--color-status-warning)]" />
              <span>{permissionsError}</span>
            </span>
            {onRetryPermissions && (
              <Button type="button" variant="outline" size="sm" onClick={onRetryPermissions}>
                {t("retry")}
              </Button>
            )}
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Confirm Sign Out Everywhere Dialog */}
      <Dialog open={logoutAllConfirmOpen} onOpenChange={setLogoutAllConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("signOutEverywhereTitle")}</DialogTitle>
            <DialogDescription>{t("signOutEverywhereBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLogoutAllConfirmOpen(false)}
              disabled={loggingOutAll}
            >
              {t("cancelAction")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={loggingOutAll}
              onClick={async () => {
                setLoggingOutAll(true);
                try {
                  await onLogoutAll();
                } finally {
                  setLoggingOutAll(false);
                  setLogoutAllConfirmOpen(false);
                }
              }}
            >
              {t("confirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
