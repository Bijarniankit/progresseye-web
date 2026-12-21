import { describe, expect, it } from "vitest";
import { ERROR_CODE_ACTIONS, resolveErrorAction } from "@/lib/api/error-map";
import { ErrorCode } from "@/lib/api/generated/model";

describe("error-map", () => {
  it("maps every generated ErrorCode in OpenAPI spec", () => {
    const generatedCodes = Object.values(ErrorCode);
    expect(generatedCodes.length).toBeGreaterThan(0);

    for (const code of generatedCodes) {
      expect(ERROR_CODE_ACTIONS[code]).toBeDefined();
      expect(ERROR_CODE_ACTIONS[code].code).toBe(code);
    }
  });

  it("falls back to status-based handling for unknown or missing error codes", () => {
    expect(resolveErrorAction(400, "SOME_FUTURE_UNKNOWN_CODE")).toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      action: "SHOW_VALIDATION_ERROR",
    });
    expect(resolveErrorAction(401, "UNKNOWN_AUTH_CODE")).toMatchObject({
      code: ErrorCode.UNAUTHORIZED,
      action: "SHOW_INVALID_CREDENTIALS",
    });
    expect(resolveErrorAction(403, undefined)).toMatchObject({
      code: ErrorCode.FORBIDDEN,
      action: "SHOW_ACCESS_DENIED",
    });
    expect(resolveErrorAction(429, "NOT_IN_ENUM")).toMatchObject({
      code: ErrorCode.RATE_LIMIT_EXCEEDED,
      action: "SHOW_RATE_LIMIT",
    });
    expect(resolveErrorAction(500, "UNEXPECTED")).toMatchObject({
      code: ErrorCode.INTERNAL_SERVER_ERROR,
      action: "SHOW_SERVER_ERROR",
    });
  });

  it("treats 401 on /auth/refresh as session loss, and 403 CSRF on refresh/logout as NOT session loss", () => {
    expect(
      resolveErrorAction(401, ErrorCode.UNAUTHORIZED, { endpoint: "/api/v1/auth/refresh" }),
    ).toMatchObject({
      action: "SESSION_LOSS",
      isSessionLoss: true,
    });

    expect(
      resolveErrorAction(403, ErrorCode.FORBIDDEN, { endpoint: "/api/v1/auth/refresh" }),
    ).toMatchObject({
      action: "SHOW_CSRF_ERROR",
      isSessionLoss: false,
    });

    expect(
      resolveErrorAction(403, ErrorCode.FORBIDDEN, { endpoint: "/api/v1/auth/logout" }),
    ).toMatchObject({
      action: "SHOW_CSRF_ERROR",
      isSessionLoss: false,
    });
  });

  it("distinguishes PlatformGuard FORBIDDEN (sign out) from PoliciesGuard FORBIDDEN_INSUFFICIENT_PERMISSIONS", () => {
    expect(resolveErrorAction(403, ErrorCode.FORBIDDEN, { isPlatformConsole: true })).toMatchObject(
      {
        action: "SIGN_OUT_PLATFORM",
        isSessionLoss: true,
      },
    );

    expect(
      resolveErrorAction(403, ErrorCode.FORBIDDEN_INSUFFICIENT_PERMISSIONS, {
        isPlatformConsole: true,
      }),
    ).toMatchObject({
      action: "SHOW_ACCESS_DENIED",
      isSessionLoss: false,
    });
  });

  it("maps STRUCTURE_IN_USE (409) to SHOW_STRUCTURE_IN_USE", () => {
    expect(resolveErrorAction(409, ErrorCode.STRUCTURE_IN_USE)).toMatchObject({
      code: ErrorCode.STRUCTURE_IN_USE,
      status: 409,
      action: "SHOW_STRUCTURE_IN_USE",
    });
  });
});
