import { ErrorCode } from "@/lib/api/generated/model";

export type ErrorUiAction =
  | "ROUTE_2FA_VERIFY"
  | "ROUTE_2FA_SETUP"
  | "ROUTE_FIRST_LOGIN"
  | "SESSION_LOSS"
  | "SIGN_OUT_PLATFORM"
  | "SHOW_ACCESS_DENIED"
  | "SHOW_CSRF_ERROR"
  | "SHOW_FEATURE_DISABLED"
  | "SHOW_VALIDATION_ERROR"
  | "SHOW_LAST_ADMIN_BANNER"
  | "SHOW_ESCALATION_ERROR"
  | "SHOW_PLATFORM_PERM_ERROR"
  | "SHOW_SELF_ASSIGN_ERROR"
  | "SHOW_SYSTEM_ROLE_IMMUTABLE"
  | "RETRY_SPAM_VERIFICATION"
  | "SHOW_INVALID_CREDENTIALS"
  | "SHOW_NOT_FOUND"
  | "SHOW_CONFLICT"
  | "SHOW_STRUCTURE_IN_USE"
  | "SHOW_MARKS_LOCKED"
  | "SHOW_RESULTS_NOT_PUBLISHED"
  | "SHOW_PAYLOAD_TOO_LARGE"
  | "SHOW_RATE_LIMIT"
  | "SHOW_SERVICE_UNAVAILABLE"
  | "SHOW_SERVER_ERROR";

export interface ErrorActionSpec {
  code: ErrorCode;
  status: number;
  action: ErrorUiAction;
  isSessionLoss?: boolean;
}

export const ERROR_CODE_ACTIONS: Record<ErrorCode, ErrorActionSpec> = {
  [ErrorCode.TWO_FACTOR_PENDING]: {
    code: ErrorCode.TWO_FACTOR_PENDING,
    status: 403,
    action: "ROUTE_2FA_VERIFY",
  },
  [ErrorCode.TWO_FACTOR_REQUIRED]: {
    code: ErrorCode.TWO_FACTOR_REQUIRED,
    status: 403,
    action: "ROUTE_2FA_SETUP",
  },
  [ErrorCode.PASSWORD_CHANGE_REQUIRED]: {
    code: ErrorCode.PASSWORD_CHANGE_REQUIRED,
    status: 403,
    action: "ROUTE_FIRST_LOGIN",
  },
  [ErrorCode.FEATURE_DISABLED]: {
    code: ErrorCode.FEATURE_DISABLED,
    status: 403,
    action: "SHOW_FEATURE_DISABLED",
  },
  [ErrorCode.FORBIDDEN_INSUFFICIENT_PERMISSIONS]: {
    code: ErrorCode.FORBIDDEN_INSUFFICIENT_PERMISSIONS,
    status: 403,
    action: "SHOW_ACCESS_DENIED",
  },
  [ErrorCode.CANNOT_REMOVE_LAST_ADMIN]: {
    code: ErrorCode.CANNOT_REMOVE_LAST_ADMIN,
    status: 400,
    action: "SHOW_LAST_ADMIN_BANNER",
  },
  [ErrorCode.PRIVILEGE_ESCALATION_PREVENTED]: {
    code: ErrorCode.PRIVILEGE_ESCALATION_PREVENTED,
    status: 403,
    action: "SHOW_ESCALATION_ERROR",
  },
  [ErrorCode.PLATFORM_PERMISSION_FORBIDDEN]: {
    code: ErrorCode.PLATFORM_PERMISSION_FORBIDDEN,
    status: 403,
    action: "SHOW_PLATFORM_PERM_ERROR",
  },
  [ErrorCode.CANNOT_SELF_ASSIGN_ROLE]: {
    code: ErrorCode.CANNOT_SELF_ASSIGN_ROLE,
    status: 403,
    action: "SHOW_SELF_ASSIGN_ERROR",
  },
  [ErrorCode.SYSTEM_ROLE_IMMUTABLE]: {
    code: ErrorCode.SYSTEM_ROLE_IMMUTABLE,
    status: 403,
    action: "SHOW_SYSTEM_ROLE_IMMUTABLE",
  },
  [ErrorCode.SPAM_VERIFICATION_FAILED]: {
    code: ErrorCode.SPAM_VERIFICATION_FAILED,
    status: 400,
    action: "RETRY_SPAM_VERIFICATION",
  },
  [ErrorCode.VALIDATION_ERROR]: {
    code: ErrorCode.VALIDATION_ERROR,
    status: 400,
    action: "SHOW_VALIDATION_ERROR",
  },
  [ErrorCode.BAD_REQUEST]: {
    code: ErrorCode.BAD_REQUEST,
    status: 400,
    action: "SHOW_VALIDATION_ERROR",
  },
  [ErrorCode.UNAUTHORIZED]: {
    code: ErrorCode.UNAUTHORIZED,
    status: 401,
    action: "SHOW_INVALID_CREDENTIALS",
  },
  [ErrorCode.FORBIDDEN]: {
    code: ErrorCode.FORBIDDEN,
    status: 403,
    action: "SHOW_ACCESS_DENIED",
  },
  [ErrorCode.NOT_FOUND]: {
    code: ErrorCode.NOT_FOUND,
    status: 404,
    action: "SHOW_NOT_FOUND",
  },
  [ErrorCode.CONFLICT]: {
    code: ErrorCode.CONFLICT,
    status: 409,
    action: "SHOW_CONFLICT",
  },
  [ErrorCode.STRUCTURE_IN_USE]: {
    code: ErrorCode.STRUCTURE_IN_USE,
    status: 409,
    action: "SHOW_STRUCTURE_IN_USE",
  },
  [ErrorCode.MARKS_LOCKED]: {
    code: ErrorCode.MARKS_LOCKED,
    status: 409,
    action: "SHOW_MARKS_LOCKED",
  },
  [ErrorCode.RESULTS_NOT_PUBLISHED]: {
    code: ErrorCode.RESULTS_NOT_PUBLISHED,
    status: 409,
    action: "SHOW_RESULTS_NOT_PUBLISHED",
  },
  [ErrorCode.UNPROCESSABLE_ENTITY]: {
    code: ErrorCode.UNPROCESSABLE_ENTITY,
    status: 422,
    action: "SHOW_VALIDATION_ERROR",
  },
  [ErrorCode.PAYLOAD_TOO_LARGE]: {
    code: ErrorCode.PAYLOAD_TOO_LARGE,
    status: 413,
    action: "SHOW_PAYLOAD_TOO_LARGE",
  },
  [ErrorCode.RATE_LIMIT_EXCEEDED]: {
    code: ErrorCode.RATE_LIMIT_EXCEEDED,
    status: 429,
    action: "SHOW_RATE_LIMIT",
  },
  [ErrorCode.INTERNAL_SERVER_ERROR]: {
    code: ErrorCode.INTERNAL_SERVER_ERROR,
    status: 500,
    action: "SHOW_SERVER_ERROR",
  },
  [ErrorCode.SERVICE_UNAVAILABLE]: {
    code: ErrorCode.SERVICE_UNAVAILABLE,
    status: 503,
    action: "SHOW_SERVICE_UNAVAILABLE",
  },
};

function statusToFallbackCode(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ErrorCode.VALIDATION_ERROR;
    case 401:
      return ErrorCode.UNAUTHORIZED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 409:
      return ErrorCode.CONFLICT;
    case 413:
      return ErrorCode.PAYLOAD_TOO_LARGE;
    case 422:
      return ErrorCode.UNPROCESSABLE_ENTITY;
    case 429:
      return ErrorCode.RATE_LIMIT_EXCEEDED;
    case 503:
      return ErrorCode.SERVICE_UNAVAILABLE;
    default:
      return ErrorCode.INTERNAL_SERVER_ERROR;
  }
}

export function isKnownErrorCode(code: unknown): code is ErrorCode {
  return typeof code === "string" && Object.hasOwn(ERROR_CODE_ACTIONS, code);
}

/**
 * Resolves a UI action from server `code` (if valid in generated ErrorCode)
 * or falls back to status-based handling for any unknown/missing code.
 * Never inspects `detail` strings.
 */
export function resolveErrorAction(
  status: number,
  code?: unknown,
  context?: { endpoint?: string; isPlatformConsole?: boolean },
): ErrorActionSpec {
  const resolvedCode = isKnownErrorCode(code) ? code : statusToFallbackCode(status);
  const base = ERROR_CODE_ACTIONS[resolvedCode];

  if (context?.endpoint?.includes("/auth/refresh") || context?.endpoint?.includes("/auth/logout")) {
    if (status === 401 && context.endpoint.includes("/auth/refresh")) {
      return { ...base, action: "SESSION_LOSS", isSessionLoss: true };
    }
    if (status === 403 && resolvedCode === ErrorCode.FORBIDDEN) {
      return { ...base, action: "SHOW_CSRF_ERROR", isSessionLoss: false };
    }
  }

  if (context?.isPlatformConsole) {
    if (resolvedCode === ErrorCode.UNAUTHORIZED || resolvedCode === ErrorCode.FORBIDDEN) {
      return { ...base, action: "SIGN_OUT_PLATFORM", isSessionLoss: true };
    }
    if (resolvedCode === ErrorCode.FORBIDDEN_INSUFFICIENT_PERMISSIONS) {
      return { ...base, action: "SHOW_ACCESS_DENIED", isSessionLoss: false };
    }
  }

  return base;
}
