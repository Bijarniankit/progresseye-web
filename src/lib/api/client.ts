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

let inMemoryAccessToken: string | null = null;
let refreshTokenHandler: (() => Promise<RefreshAttemptResult>) | null = null;
let sessionLossHandler: (() => void) | null = null;

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function configureApiAuthHooks(hooks: {
  onRefresh: (() => Promise<RefreshAttemptResult>) | null;
  onSessionLoss: (() => void) | null;
}): void {
  refreshTokenHandler = hooks.onRefresh;
  sessionLossHandler = hooks.onSessionLoss;
}

const AUTH_SKIP_RETRY_PATHS = [
  "/api/v1/auth/login",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
  "/api/v1/auth/logout-all",
  "/api/v1/auth/2fa/setup",
  "/api/v1/auth/2fa/enable",
  "/api/v1/auth/2fa/verify",
  "/api/v1/auth/2fa/recovery",
];

const AUTH_SKIP_RETRY_PREFIXES = ["/api/v1/platform/"];

export function shouldAttemptRefreshOn401(url: string): boolean {
  const pathname = url.split("?")[0] ?? url;
  if (AUTH_SKIP_RETRY_PREFIXES.some((prefix) => pathname.includes(prefix))) {
    return false;
  }
  return !AUTH_SKIP_RETRY_PATHS.some((path) => pathname.endsWith(path));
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

async function parseErrorAndThrow(response: Response, endpointUrl: string): Promise<never> {
  const errorBody = (await response.json().catch(() => ({}))) as ProblemDetailsPayload;
  const retryAfterHeader = response.headers.get("Retry-After");
  const retryAfter = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
  const action = resolveErrorAction(response.status, errorBody.code, { endpoint: endpointUrl });
  if (action.isSessionLoss) {
    sessionLossHandler?.();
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
  const execute = (tokenOverride?: string | null) => {
    const tokenToUse = tokenOverride !== undefined ? tokenOverride : inMemoryAccessToken;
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
      method: config.method || options.method || "GET",
      signal: config.signal || options.signal,
      headers,
      body,
      credentials: "include",
    });
  };

  let response = await execute();

  if (response.status === 401 && shouldAttemptRefreshOn401(targetUrl) && refreshTokenHandler) {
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
    await parseErrorAndThrow(response, targetUrl);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
};

export default customFetchInstance;
