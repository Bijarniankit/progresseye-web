import path from "node:path";
import bundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";
import { validateProductionTurnstileConfig } from "./src/config/turnstile-env";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
  openAnalyzer: false,
});

validateProductionTurnstileConfig({
  appEnv: process.env.NEXT_PUBLIC_APP_ENV,
  hasLeadBackend: process.env.NEXT_PUBLIC_HAS_LEAD_BACKEND,
  siteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
});

const baseConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "font-src 'self' data:",
              "form-action 'self'",
              "frame-ancestors 'none'",
              "img-src 'self' data:",
              "object-src 'none'",
              "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
              "frame-src https://challenges.cloudflare.com",
              "style-src 'self' 'unsafe-inline'",
              "connect-src 'self' https://challenges.cloudflare.com",
            ].join("; "),
          },
          {
            key: "Strict-Transport-Security",
            value: [
              `max-age=${
                process.env.HSTS_MAX_AGE_SECONDS
                  ? Number.parseInt(process.env.HSTS_MAX_AGE_SECONDS, 10)
                  : process.env.NEXT_PUBLIC_APP_ENV === "production"
                    ? 300
                    : 86400
              }`,
              process.env.HSTS_INCLUDE_SUBDOMAINS === "true" ? "includeSubDomains" : null,
              process.env.HSTS_PRELOAD === "true" ? "preload" : null,
            ]
              .filter(Boolean)
              .join("; "),
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
        ],
      },
      {
        source: "/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/verify-email",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/join-school",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/forgot-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/first-login",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/2fa/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/dashboard",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/roles",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/roles/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/academic/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/timetable",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/timetable/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/attendance",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/attendance/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/people",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/people/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/settings/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/platform",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/platform/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/platform/first-login",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/platform/2fa",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/pricing",
        destination: "/get-started",
        permanent: true, // HTTP 308 permanent redirect per Phase 4 spec
      },
    ];
  },
  async rewrites() {
    const apiInternalUrl =
      process.env.API_INTERNAL_URL || process.env.API_BASE_URL || "http://localhost:4000";
    return [
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl}/api/:path*`,
      },
    ];
  },
};

const nextConfig = async (): Promise<NextConfig> => {
  if (process.platform === "win32") {
    return withBundleAnalyzer({
      ...baseConfig,
      turbopack: {
        resolveAlias: {
          "next-intl/config": "./src/i18n/request.ts",
        },
      },
      webpack: (webpackConfig) => {
        webpackConfig.resolve.alias = {
          ...webpackConfig.resolve.alias,
          "next-intl/config": path.resolve("./src/i18n/request.ts"),
        };
        return webpackConfig;
      },
    });
  }

  // Official plugin on Linux / CI / Docker
  const { default: createNextIntlPlugin } = await import("next-intl/plugin");
  const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
  return withBundleAnalyzer(withNextIntl(baseConfig));
};

export default nextConfig;
