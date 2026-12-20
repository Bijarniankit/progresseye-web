import type { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import { ErrorCode, type ProblemInvalidParamDto } from "@/lib/api/generated/model";

export type PlatformUiErrorKind =
  | "session_expired"
  | "access_denied"
  | "validation"
  | "conflict"
  | "not_found"
  | "rate_limit"
  | "unavailable"
  | "pending_redirect"
  | "generic";

export interface PlatformMappedError {
  kind: PlatformUiErrorKind;
  code: ErrorCode;
  fieldErrors: Record<string, string>;
  retryAfter?: number;
  redirectStep?: "login" | "first-login" | "2fa-setup" | "2fa-verify";
}

/**
 * Maps any API error from platform endpoints strictly by HTTP status, ErrorCode, and invalidParams.
 * Never inspects `detail` strings per docs/api/error-codes.md.
 */
export function mapPlatformApiError(
  err: ApiProblemError,
  options: { isPlatformConsole?: boolean; hasInvalidParamsFallback?: boolean } = {},
): PlatformMappedError {
  const { isPlatformConsole = true } = options;
  const resolved = resolveErrorAction(err.status, err.problem.code, { isPlatformConsole });

  const fieldErrors: Record<string, string> = {};
  if (Array.isArray(err.problem.invalidParams)) {
    for (const param of err.problem.invalidParams as ProblemInvalidParamDto[]) {
      if (param?.name && param.reason && !fieldErrors[param.name]) {
        fieldErrors[param.name] = param.reason;
      }
    }
  }

  if (resolved.action === "SIGN_OUT_PLATFORM") {
    return { kind: "session_expired", code: resolved.code, fieldErrors };
  }

  if (resolved.action === "SHOW_ACCESS_DENIED") {
    return { kind: "access_denied", code: resolved.code, fieldErrors };
  }

  if (resolved.action === "ROUTE_FIRST_LOGIN") {
    return {
      kind: "pending_redirect",
      code: resolved.code,
      fieldErrors,
      redirectStep: "first-login",
    };
  }

  if (resolved.action === "ROUTE_2FA_SETUP") {
    return {
      kind: "pending_redirect",
      code: resolved.code,
      fieldErrors,
      redirectStep: "2fa-setup",
    };
  }

  if (resolved.action === "ROUTE_2FA_VERIFY") {
    return {
      kind: "pending_redirect",
      code: resolved.code,
      fieldErrors,
      redirectStep: "2fa-verify",
    };
  }

  if (resolved.action === "SHOW_RATE_LIMIT") {
    return {
      kind: "rate_limit",
      code: resolved.code,
      fieldErrors,
      retryAfter: err.retryAfter,
    };
  }

  if (resolved.action === "SHOW_VALIDATION_ERROR") {
    return { kind: "validation", code: resolved.code, fieldErrors };
  }

  if (resolved.action === "SHOW_CONFLICT") {
    return { kind: "conflict", code: resolved.code, fieldErrors };
  }

  if (resolved.action === "SHOW_NOT_FOUND") {
    return { kind: "not_found", code: resolved.code, fieldErrors };
  }

  if (resolved.action === "SHOW_SERVICE_UNAVAILABLE") {
    return { kind: "unavailable", code: resolved.code, fieldErrors };
  }

  if (resolved.code === ErrorCode.UNAUTHORIZED) {
    return { kind: "session_expired", code: resolved.code, fieldErrors };
  }

  return { kind: "generic", code: resolved.code, fieldErrors };
}
