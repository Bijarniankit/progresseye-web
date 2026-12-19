"use client";

import defaultMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import * as React from "react";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/lib/auth/auth-context";
import { PlatformAuthProvider } from "@/lib/platform/platform-auth-context";

// Only pass namespaces used by client components (nav, footer, auth, app)
const clientMessages = {
  nav: defaultMessages.nav,
  footer: defaultMessages.footer,
  auth: defaultMessages.auth,
  app: defaultMessages.app,
};

interface RootProviderProps {
  children: React.ReactNode;
  locale?: string;
  messages?: AbstractIntlMessages;
}

export function RootProvider({
  children,
  locale = "en",
  messages = clientMessages as unknown as AbstractIntlMessages,
}: RootProviderProps) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kolkata">
          <NuqsAdapter>
            <AuthProvider>
              <PlatformAuthProvider>{children}</PlatformAuthProvider>
            </AuthProvider>
          </NuqsAdapter>
          <Toaster />
        </NextIntlClientProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
