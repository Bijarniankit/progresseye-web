import { resolveErrorAction } from "@/lib/api/error-map";

export interface RequestConfig {
  url: string;
  method: string;
  params?: Record<string, string | number | boolean | undefined | null>;
  data?: unknown;
  signal?: AbortSignal;
  headers?: HeadersInit;
}

export interface ProblemInvalidParam {
  name: string;
  reason: string;
}

export interface ProblemDetailsPayload {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  code?: string;
  invalidParams?: ProblemInvalidParam[];
  blockedPermissions?: string[];
  [key: string]: unknown;
}

export class ApiProblemError extends Error {
  public readonly status: number;
  public readonly problem: ProblemDetailsPayload;
  public readonly retryAfter?: number;

  constructor(status: number, problem: ProblemDetailsPayload = {}, retryAfter?: number) {
    const message =
      problem.detail ||
      (typeof problem.message === "string" ? problem.message : undefined) ||
      problem.title ||
      `API error: ${status}`;
    super(message);
    this.name = "ApiProblemError";
    this.status = status;
    this.problem = problem;
    this.retryAfter = retryAfter;
  }
}

export type RefreshAttemptResult =
  | { kind: "success"; accessToken: string }
  | { kind: "session_lost" }
  | { kind: "transient_failure"; error?: unknown };

export type EndpointAuthKind = "public" | "tenant_bearer" | "platform_public" | "platform_bearer";

interface EndpointClassificationRule {
  method: string;
  path: string;
  pattern: RegExp;
  kind: EndpointAuthKind;
}

function compilePathPattern(templatePath: string): RegExp {
  const escaped = templatePath
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\\\{[^/]+\\\}/g, "[^/]+");
  return new RegExp(`^${escaped}$`);
}

function rule(method: string, path: string, kind: EndpointAuthKind): EndpointClassificationRule {
  return { method: method.toUpperCase(), path, pattern: compilePathPattern(path), kind };
}

/**
 * Explicit allowlist classification for every OpenAPI operation.
 * Any unlisted path defaults to "unknown" (never receives tenant or platform tokens, never refreshes).
 */
export const API_ENDPOINT_CLASSIFICATION: readonly EndpointClassificationRule[] = [
  // Health & Public marketing endpoints
  rule("GET", "/api/v1/health/live", "public"),
  rule("GET", "/api/v1/health/ready", "public"),
  rule("POST", "/api/v1/public/contact", "public"),
  rule("POST", "/api/v1/public/demo", "public"),
  rule("POST", "/api/v1/public/newsletter", "public"),

  // Public & pending-token tenant auth endpoints (never receive tenant access token, never refresh)
  rule("POST", "/api/v1/auth/login", "public"),
  rule("POST", "/api/v1/auth/refresh", "public"),
  rule("POST", "/api/v1/auth/logout", "public"),
  rule("POST", "/api/v1/auth/password-strength", "public"),
  rule("POST", "/api/v1/auth/first-login-password", "public"),
  rule("POST", "/api/v1/auth/invites/join", "public"),
  rule("POST", "/api/v1/auth/forgot-password", "public"),
  rule("POST", "/api/v1/auth/reset-password", "public"),
  rule("POST", "/api/v1/auth/verify-email", "public"),
  rule("POST", "/api/v1/auth/verify-email/resend", "public"),
  rule("POST", "/api/v1/auth/2fa/verify", "public"),
  rule("POST", "/api/v1/auth/2fa/recovery", "public"),
  rule("POST", "/api/v1/auth/sms/send-otp", "public"),

  // Tenant bearer-authenticated endpoints
  rule("POST", "/api/v1/auth/logout-all", "tenant_bearer"),
  rule("GET", "/api/v1/auth/sessions", "tenant_bearer"),
  rule("DELETE", "/api/v1/auth/sessions/{id}", "tenant_bearer"),
  rule("POST", "/api/v1/auth/change-password", "tenant_bearer"),
  rule("GET", "/api/v1/auth/me", "tenant_bearer"),
  rule("POST", "/api/v1/auth/2fa/setup", "tenant_bearer"),
  rule("POST", "/api/v1/auth/2fa/enable", "tenant_bearer"),
  rule("POST", "/api/v1/auth/2fa/disable", "tenant_bearer"),
  rule("POST", "/api/v1/auth/2fa/recovery/regenerate", "tenant_bearer"),
  rule("GET", "/api/v1/identity/features", "tenant_bearer"),
  rule("GET", "/api/v1/identity/features/enabled", "tenant_bearer"),
  rule("GET", "/api/v1/identity/permissions", "tenant_bearer"),
  rule("GET", "/api/v1/identity/roles", "tenant_bearer"),
  rule("POST", "/api/v1/identity/roles", "tenant_bearer"),
  rule("GET", "/api/v1/identity/roles/{id}", "tenant_bearer"),
  rule("PUT", "/api/v1/identity/roles/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/identity/roles/{id}", "tenant_bearer"),
  rule("POST", "/api/v1/identity/roles/{id}/clone", "tenant_bearer"),
  rule("POST", "/api/v1/identity/roles/assign", "tenant_bearer"),
  rule("POST", "/api/v1/identity/roles/unassign", "tenant_bearer"),
  rule("GET", "/api/v1/identity/users", "tenant_bearer"),
  rule("POST", "/api/v1/identity/users/{id}/deactivate", "tenant_bearer"),
  rule("GET", "/api/v1/identity/users/me/effective-permissions", "tenant_bearer"),
  rule("POST", "/api/v1/identity/invites", "tenant_bearer"),

  // Academic structure endpoints (Phase 15a)
  rule("GET", "/api/v1/academic/years", "tenant_bearer"),
  rule("POST", "/api/v1/academic/years", "tenant_bearer"),
  rule("PUT", "/api/v1/academic/years/{id}", "tenant_bearer"),
  rule("POST", "/api/v1/academic/years/{id}/activate", "tenant_bearer"),
  rule("DELETE", "/api/v1/academic/years/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/academic/years/{yearId}/terms", "tenant_bearer"),
  rule("POST", "/api/v1/academic/years/{yearId}/terms", "tenant_bearer"),
  rule("PUT", "/api/v1/academic/terms/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/academic/terms/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/academic/classes", "tenant_bearer"),
  rule("POST", "/api/v1/academic/classes", "tenant_bearer"),
  rule("PUT", "/api/v1/academic/classes/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/academic/classes/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/academic/sections", "tenant_bearer"),
  rule("POST", "/api/v1/academic/sections", "tenant_bearer"),
  rule("PUT", "/api/v1/academic/sections/{id}", "tenant_bearer"),
  rule("PUT", "/api/v1/academic/sections/{id}/teacher", "tenant_bearer"),
  rule("DELETE", "/api/v1/academic/sections/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/academic/subjects", "tenant_bearer"),
  rule("POST", "/api/v1/academic/subjects", "tenant_bearer"),
  rule("PUT", "/api/v1/academic/subjects/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/academic/subjects/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/academic/sections/{sectionId}/subjects", "tenant_bearer"),
  rule("POST", "/api/v1/academic/sections/{sectionId}/subjects", "tenant_bearer"),
  rule("PUT", "/api/v1/academic/section-subjects/{id}/teacher", "tenant_bearer"),
  rule("DELETE", "/api/v1/academic/section-subjects/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/academic/teachers", "tenant_bearer"),

  // People endpoints (Phase 15b)
  rule("GET", "/api/v1/people/staff", "tenant_bearer"),
  rule("POST", "/api/v1/people/staff", "tenant_bearer"),
  rule("GET", "/api/v1/people/staff/{id}", "tenant_bearer"),
  rule("PUT", "/api/v1/people/staff/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/people/staff/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/people/students", "tenant_bearer"),
  rule("POST", "/api/v1/people/students", "tenant_bearer"),
  rule("GET", "/api/v1/people/students/{id}", "tenant_bearer"),
  rule("PUT", "/api/v1/people/students/{id}", "tenant_bearer"),
  rule("POST", "/api/v1/people/students/{id}/status", "tenant_bearer"),
  rule("POST", "/api/v1/people/students/{id}/enrollments", "tenant_bearer"),
  rule("POST", "/api/v1/people/students/{id}/enrollments/transfer", "tenant_bearer"),
  rule("GET", "/api/v1/people/guardians", "tenant_bearer"),
  rule("POST", "/api/v1/people/guardians", "tenant_bearer"),
  rule("PUT", "/api/v1/people/guardians/{id}", "tenant_bearer"),
  rule("POST", "/api/v1/people/students/{id}/guardians", "tenant_bearer"),
  rule("DELETE", "/api/v1/people/students/{id}/guardians/{guardianId}", "tenant_bearer"),
  rule("POST", "/api/v1/people/parent-requests", "tenant_bearer"),
  rule("GET", "/api/v1/people/parent-requests", "tenant_bearer"),
  rule("POST", "/api/v1/people/parent-requests/{id}/review", "tenant_bearer"),
  rule("POST", "/api/v1/people/students/{id}/photo/upload-url", "tenant_bearer"),
  rule("POST", "/api/v1/people/students/{id}/photo/confirm", "tenant_bearer"),
  rule("GET", "/api/v1/people/students/{id}/photo-url", "tenant_bearer"),

  // Bulk import endpoints (Phase 15c)
  rule("GET", "/api/v1/imports/templates/{entity}", "tenant_bearer"),
  rule("POST", "/api/v1/imports/upload-url", "tenant_bearer"),
  rule("POST", "/api/v1/imports/jobs", "tenant_bearer"),
  rule("GET", "/api/v1/imports/jobs", "tenant_bearer"),
  rule("GET", "/api/v1/imports/jobs/{id}", "tenant_bearer"),
  rule("POST", "/api/v1/imports/jobs/{id}/commit", "tenant_bearer"),
  rule("GET", "/api/v1/imports/jobs/{id}/error-report", "tenant_bearer"),

  // Timetable endpoints (Phase 16a)
  rule("GET", "/api/v1/timetable/periods", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/periods", "tenant_bearer"),
  rule("PUT", "/api/v1/timetable/periods/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/timetable/periods/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/timetable/rooms", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/rooms", "tenant_bearer"),
  rule("PUT", "/api/v1/timetable/rooms/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/timetable/rooms/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/timetable/slots", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/slots", "tenant_bearer"),
  rule("PUT", "/api/v1/timetable/slots/{id}", "tenant_bearer"),
  rule("DELETE", "/api/v1/timetable/slots/{id}", "tenant_bearer"),
  rule("GET", "/api/v1/timetable/leaves", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/leaves", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/leaves/{id}/approve", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/leaves/{id}/reject", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/leaves/{id}/cancel", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/leaves/{id}/revoke", "tenant_bearer"),
  rule("GET", "/api/v1/timetable/substitutions", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/substitutions", "tenant_bearer"),
  rule("POST", "/api/v1/timetable/substitutions/{id}/cancel", "tenant_bearer"),

  // Attendance endpoints (Phase 16b)
  rule("GET", "/api/v1/attendance/settings", "tenant_bearer"),
  rule("PUT", "/api/v1/attendance/settings", "tenant_bearer"),
  rule("POST", "/api/v1/attendance/records/bulk", "tenant_bearer"),
  rule("GET", "/api/v1/attendance/records", "tenant_bearer"),
  rule("GET", "/api/v1/attendance/reports/monthly", "tenant_bearer"),
  rule("GET", "/api/v1/attendance/reports/student/{studentId}", "tenant_bearer"),
  rule("GET", "/api/v1/attendance/reports/export", "tenant_bearer"),
  rule("GET", "/api/v1/attendance/devices", "tenant_bearer"),
  rule("POST", "/api/v1/attendance/devices", "tenant_bearer"),
  rule("POST", "/api/v1/attendance/devices/{id}/rotate-key", "tenant_bearer"),
  rule("POST", "/api/v1/attendance/devices/{id}/revoke-secondary-key", "tenant_bearer"),
  rule("DELETE", "/api/v1/attendance/devices/{id}", "tenant_bearer"),
  rule("PUT", "/api/v1/attendance/students/{studentId}/device-card", "tenant_bearer"),
  rule("POST", "/api/v1/attendance/devices/punch", "public"),

  // Assessment endpoints (Phase 17)
  rule("POST", "/api/v1/assessment/grading-schemes/seed-templates", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/grading-schemes", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/grading-schemes", "tenant_bearer"),
  rule("PUT", "/api/v1/assessment/grading-schemes/{schemeId}", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/exams", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/exams", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/exams/{examId}", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/exams/{examId}/subjects", "tenant_bearer"),
  rule("DELETE", "/api/v1/assessment/exams/{examId}/subjects/{examSubjectId}", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/exams/{examId}/excluded-subjects", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/exams/{examId}/release-schedule", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/exams/{examId}/subjects/{examSubjectId}/marks", "tenant_bearer"),
  rule("PUT", "/api/v1/assessment/exams/{examId}/subjects/{examSubjectId}/marks", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/exams/{examId}/subjects/{examSubjectId}/lock", "tenant_bearer"),
  rule(
    "POST",
    "/api/v1/assessment/exams/{examId}/subjects/{examSubjectId}/unlock",
    "tenant_bearer",
  ),
  rule("GET", "/api/v1/assessment/moderations", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/moderations", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/moderations/{moderationId}/review", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/disputes", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/disputes", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/disputes/{disputeId}/resolve", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/exams/{examId}/classes/{classId}/publish", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/exams/{examId}/classes/{classId}/unpublish", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/exams/{examId}/results", "tenant_bearer"),
  rule("PUT", "/api/v1/assessment/terms/{termId}/grading-scheme", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/terms/{termId}/results", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/school-logo/upload-intent", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/school-logo/confirm", "tenant_bearer"),
  rule("DELETE", "/api/v1/assessment/school-logo", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/exams/{examId}/hall-tickets", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/exams/{examId}/hall-tickets/pdf", "tenant_bearer"),
  rule(
    "POST",
    "/api/v1/assessment/exams/{examId}/classes/{classId}/report-cards/generate",
    "tenant_bearer",
  ),
  rule("GET", "/api/v1/assessment/report-card-jobs/{jobId}", "tenant_bearer"),
  rule("POST", "/api/v1/assessment/report-card-jobs/{jobId}/retry", "tenant_bearer"),
  rule("GET", "/api/v1/assessment/exams/{examId}/report-cards/{studentId}/pdf", "tenant_bearer"),

  // Platform public auth endpoints
  rule("POST", "/api/v1/platform/auth/login", "platform_public"),
  rule("POST", "/api/v1/platform/auth/first-login-password", "platform_public"),
  rule("POST", "/api/v1/platform/auth/2fa/setup", "platform_public"),
  rule("POST", "/api/v1/platform/auth/2fa/enable", "platform_public"),
  rule("POST", "/api/v1/platform/auth/2fa/verify", "platform_public"),

  // Platform bearer-authenticated endpoints (separate platform token holder, never tenant token/refresh)
  rule("GET", "/api/v1/platform/schools", "platform_bearer"),
  rule("POST", "/api/v1/platform/schools", "platform_bearer"),
  rule("POST", "/api/v1/platform/schools/{id}/reseed-roles", "platform_bearer"),
  rule("POST", "/api/v1/platform/schools/{id}/invites", "platform_bearer"),
  rule("PUT", "/api/v1/platform/schools/{id}/features/{featureKey}", "platform_bearer"),
];

function extractApiPathname(url: string): string {
  const withoutQuery = (url.split("?")[0] ?? url).trim();
  if (withoutQuery.startsWith("http://") || withoutQuery.startsWith("https://")) {
    try {
      return new URL(withoutQuery).pathname;
    } catch {
      return withoutQuery;
    }
  }
  return withoutQuery;
}

export function classifyApiEndpoint(url: string, method = "GET"): EndpointAuthKind | "unknown" {
  const pathname = extractApiPathname(url);
  const normalizedMethod = method.toUpperCase();
  const match = API_ENDPOINT_CLASSIFICATION.find(
    (entry) => entry.method === normalizedMethod && entry.pattern.test(pathname),
  );
  if (match) return match.kind;
  if (pathname.startsWith("/api/v1/platform/")) {
    return "platform_public";
  }
  return "unknown";
}

let inMemoryAccessToken: string | null = null;
let inMemoryPlatformToken: string | null = null;
let refreshTokenHandler: (() => Promise<RefreshAttemptResult>) | null = null;
let sessionLossHandler: (() => void) | null = null;
let platformSessionLossHandler: (() => void) | null = null;

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setInMemoryPlatformToken(token: string | null): void {
  inMemoryPlatformToken = token;
}

export function getInMemoryPlatformToken(): string | null {
  return inMemoryPlatformToken;
}

export function configureApiAuthHooks(hooks: {
  onRefresh: (() => Promise<RefreshAttemptResult>) | null;
  onSessionLoss: (() => void) | null;
}): void {
  refreshTokenHandler = hooks.onRefresh;
  sessionLossHandler = hooks.onSessionLoss;
}

export function configurePlatformAuthHooks(hooks: {
  onPlatformSessionLoss: (() => void) | null;
}): void {
  platformSessionLossHandler = hooks.onPlatformSessionLoss;
}

function hasExplicitAuthorizationHeader(headers?: HeadersInit): boolean {
  if (!headers) return false;
  if (headers instanceof Headers) {
    return headers.has("authorization");
  }
  if (Array.isArray(headers)) {
    return headers.some(([key]) => key.toLowerCase() === "authorization");
  }
  return Object.keys(headers).some((key) => key.toLowerCase() === "authorization");
}

export function shouldAttemptRefreshOn401(
  url: string,
  options?: { method?: string; hasExplicitAuth?: boolean; hasInMemoryToken?: boolean },
): boolean {
  const kind = classifyApiEndpoint(url, options?.method ?? "GET");
  if (kind !== "tenant_bearer") {
    return false;
  }
  const hasExplicitAuth = options?.hasExplicitAuth ?? false;
  const hasInMemoryToken = options?.hasInMemoryToken ?? Boolean(inMemoryAccessToken);
  return hasInMemoryToken && !hasExplicitAuth;
}

function buildTargetUrl(config: RequestConfig): string {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/api/v1";
  let targetUrl = config.url.startsWith("http")
    ? config.url
    : `${baseUrl.replace(/\/api\/v1$/, "")}${config.url}`;

  if (config.params) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(config.params)) {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    }
    const queryString = searchParams.toString();
    if (queryString) {
      targetUrl += (targetUrl.includes("?") ? "&" : "?") + queryString;
    }
  }
  return targetUrl;
}

async function parseErrorAndThrow(
  response: Response,
  endpointUrl: string,
  endpointKind: EndpointAuthKind | "unknown",
): Promise<never> {
  const errorBody = (await response.json().catch(() => ({}))) as ProblemDetailsPayload;
  const retryAfterHeader = response.headers.get("Retry-After");
  const retryAfter = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
  const isPlatformConsole = endpointKind === "platform_bearer";
  const action = resolveErrorAction(response.status, errorBody.code, {
    endpoint: endpointUrl,
    isPlatformConsole,
  });
  if (action.isSessionLoss) {
    if (isPlatformConsole) {
      inMemoryPlatformToken = null;
      platformSessionLossHandler?.();
    } else {
      sessionLossHandler?.();
    }
  }
  throw new ApiProblemError(
    response.status,
    errorBody,
    Number.isNaN(retryAfter) ? undefined : retryAfter,
  );
}

export const customFetchInstance = async <T>(
  config: RequestConfig,
  options: RequestInit = {},
): Promise<T> => {
  const targetUrl = buildTargetUrl(config);
  const method = (config.method || options.method || "GET").toUpperCase();
  const endpointKind = classifyApiEndpoint(targetUrl, method);

  const execute = (tokenOverride?: string | null) => {
    const defaultToken =
      endpointKind === "tenant_bearer"
        ? inMemoryAccessToken
        : endpointKind === "platform_bearer"
          ? inMemoryPlatformToken
          : null;
    const tokenToUse = tokenOverride !== undefined ? tokenOverride : defaultToken;
    const body =
      config.data !== undefined
        ? typeof config.data === "string"
          ? config.data
          : JSON.stringify(config.data)
        : options.body;

    const headers: Record<string, string> = {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(config.headers as Record<string, string> | undefined),
      ...(options.headers as Record<string, string> | undefined),
    };
    if (tokenToUse && !headers.Authorization && !headers.authorization) {
      headers.Authorization = `Bearer ${tokenToUse}`;
    }

    return fetch(targetUrl, {
      ...options,
      method,
      signal: config.signal || options.signal,
      headers,
      body,
      credentials: "include",
    });
  };

  const sentWithExplicitAuth =
    hasExplicitAuthorizationHeader(config.headers) ||
    hasExplicitAuthorizationHeader(options.headers);
  const sentWithInMemoryToken =
    endpointKind === "tenant_bearer" && Boolean(inMemoryAccessToken) && !sentWithExplicitAuth;

  let response = await execute();

  if (
    response.status === 401 &&
    shouldAttemptRefreshOn401(targetUrl, {
      method,
      hasExplicitAuth: sentWithExplicitAuth,
      hasInMemoryToken: sentWithInMemoryToken,
    }) &&
    refreshTokenHandler
  ) {
    const refreshResult = await refreshTokenHandler();
    if (refreshResult.kind === "success") {
      response = await execute(refreshResult.accessToken);
    } else if (refreshResult.kind === "session_lost") {
      sessionLossHandler?.();
    } else {
      if (refreshResult.error instanceof ApiProblemError) {
        throw refreshResult.error;
      }
      throw new ApiProblemError(503, {
        code: "SERVICE_UNAVAILABLE",
        detail: "Session refresh temporarily unavailable. Please retry.",
      });
    }
  }

  if (!response.ok) {
    await parseErrorAndThrow(response, targetUrl, endpointKind);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (
    contentType.includes("text/csv") ||
    contentType.includes("spreadsheetml") ||
    contentType.includes("application/octet-stream")
  ) {
    return (await response.blob()) as T;
  }

  return (await response.json()) as T;
};

export default customFetchInstance;
