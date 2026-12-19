import { type NextRequest, NextResponse } from "next/server";
import {
  extractHostTenantSlug,
  normalizeAndValidateSlug,
  TENANT_SLUG_COOKIE,
  TENANT_SLUG_HEADER,
} from "@/lib/auth/tenant-slug";

/**
 * ProgressEye Web Proxy (Next.js 16)
 * Tenant-slug validation only (DECISIONS.md D-042):
 * - Strips any client-supplied `x-tenant-slug` header.
 * - Resolves and validates slug from Host label or `pe_last_school_slug` cookie.
 * - Never performs auth redirects (refresh cookie is Path=/api/v1/auth).
 */
export default function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(TENANT_SLUG_HEADER);

  const pathname = request.nextUrl.pathname;
  const isPlatformRoute = pathname === "/platform" || pathname.startsWith("/platform/");

  if (!isPlatformRoute) {
    const hostSlug = extractHostTenantSlug(request.headers.get("host"));
    const cookieSlug = normalizeAndValidateSlug(request.cookies.get(TENANT_SLUG_COOKIE)?.value);
    const resolvedSlug = hostSlug ?? cookieSlug;

    if (resolvedSlug) {
      requestHeaders.set(TENANT_SLUG_HEADER, resolvedSlug);
    }
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$).*)",
  ],
};
