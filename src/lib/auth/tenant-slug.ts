export const TENANT_SLUG_COOKIE = "pe_last_school_slug";
export const TENANT_SLUG_HEADER = "x-tenant-slug";

export const TENANT_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])?$/;

export const RESERVED_TENANT_SLUGS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "www",
  "app",
  "api",
  "admin",
  "platform",
  "progresseye",
  "system",
  "system-platform",
]);

export function normalizeAndValidateSlug(raw?: string | null): string | null {
  if (!raw) return null;
  const candidate = raw.trim().toLowerCase();
  if (!candidate || RESERVED_TENANT_SLUGS.has(candidate)) {
    return null;
  }
  return TENANT_SLUG_REGEX.test(candidate) ? candidate : null;
}

/**
 * Extracts a tenant slug from the Host header.
 * - `localhost` / `127.0.0.1` / `*.localhost` yield `null`.
 * - Reserved subdomains (`www`, `app`, `api`, `admin`, `platform`) yield `null`.
 * - Multi-label hostnames like `greenwood.progresseye.com` yield `greenwood`.
 */
export function extractHostTenantSlug(hostHeader?: string | null): string | null {
  if (!hostHeader) return null;
  const hostWithoutPort = hostHeader.split(":")[0]?.trim().toLowerCase() ?? "";
  if (
    !hostWithoutPort ||
    hostWithoutPort === "localhost" ||
    hostWithoutPort.endsWith(".localhost") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostWithoutPort)
  ) {
    return null;
  }

  const parts = hostWithoutPort.split(".");
  if (parts.length < 3) {
    return null;
  }

  return normalizeAndValidateSlug(parts[0]);
}

/**
 * Resolves the tenant slug in exact priority order:
 * 1. Trusted Host subdomain label
 * 2. `pe_last_school_slug` cookie
 * 3. Explicit form field
 */
export function resolveTenantSlug(input: {
  host?: string | null;
  cookieSlug?: string | null;
  formSlug?: string | null;
}): string | null {
  return (
    extractHostTenantSlug(input.host) ??
    normalizeAndValidateSlug(input.cookieSlug) ??
    normalizeAndValidateSlug(input.formSlug)
  );
}
