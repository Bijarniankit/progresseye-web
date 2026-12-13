import Link from "next/link";
import type * as React from "react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh flex flex-col bg-[var(--color-surface)] text-[var(--color-text)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:rounded-[var(--radius-md)] focus:bg-[var(--color-brand)] focus:text-[var(--color-brand-foreground)]"
      >
        Skip to main content
      </a>

      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface-card)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="font-display text-lg font-bold tracking-tight text-[var(--color-text)]"
          >
            ProgressEye
          </Link>
          <Link
            href="/demo"
            className="text-sm font-medium text-[var(--color-brand)] hover:underline"
          >
            Request a school demo
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        className="flex-1 flex items-center justify-center px-4 py-12 sm:px-6 lg:px-8"
      >
        {children}
      </main>

      <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface-card)] py-6 text-center text-xs text-[var(--color-text-muted)]">
        <div className="max-w-5xl mx-auto px-4 flex flex-wrap items-center justify-center gap-4">
          <span>ProgressEye</span>
          <Link href="/privacy" className="hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="hover:underline">
            Terms
          </Link>
        </div>
      </footer>
    </div>
  );
}
