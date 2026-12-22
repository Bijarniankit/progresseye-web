"use client";

import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import { ErrorCode } from "@/lib/api/generated/model";

export type PeopleErrorKey =
  | "errorValidation"
  | "errorConflict"
  | "errorNotFound"
  | "errorForbidden"
  | "errorRateLimited"
  | "errorPayloadTooLarge"
  | "errorGeneric";

/**
 * Maps API errors strictly by status and ErrorCode to static i18n messages.
 * Never echoes `detail`, `invalidParams`, or student/guardian PII into UI errors or logs.
 */
export function mapPeopleError(err: unknown, t: (key: PeopleErrorKey) => string): string {
  if (err instanceof ApiProblemError) {
    const resolved = resolveErrorAction(err.status, err.problem.code);
    if (resolved.code === ErrorCode.CONFLICT) {
      return t("errorConflict");
    }
    if (resolved.code === ErrorCode.NOT_FOUND) {
      return t("errorNotFound");
    }
    if (
      resolved.code === ErrorCode.FORBIDDEN ||
      resolved.code === ErrorCode.FORBIDDEN_INSUFFICIENT_PERMISSIONS
    ) {
      return t("errorForbidden");
    }
    if (resolved.code === ErrorCode.RATE_LIMIT_EXCEEDED) {
      return t("errorRateLimited");
    }
    if (resolved.code === ErrorCode.PAYLOAD_TOO_LARGE) {
      return t("errorPayloadTooLarge");
    }
    if (
      resolved.code === ErrorCode.VALIDATION_ERROR ||
      resolved.code === ErrorCode.BAD_REQUEST ||
      resolved.code === ErrorCode.UNPROCESSABLE_ENTITY
    ) {
      return t("errorValidation");
    }
  }
  return t("errorGeneric");
}

export function PeopleErrorAlert({
  message,
  onRetry,
  retryLabel,
}: {
  message: string | null;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-status-danger-border)] bg-[var(--color-status-danger-bg)] p-3.5 text-sm text-[var(--color-status-danger-text)]"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onRetry && retryLabel && (
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatEmploymentType(
  value: string | null | undefined,
  tStaff: (
    key:
      | "employmentTypeFullTime"
      | "employmentTypePartTime"
      | "employmentTypeContract"
      | "employmentTypeVisiting",
  ) => string,
): string {
  switch (value) {
    case "full_time":
      return tStaff("employmentTypeFullTime");
    case "part_time":
      return tStaff("employmentTypePartTime");
    case "contract":
      return tStaff("employmentTypeContract");
    case "visiting":
      return tStaff("employmentTypeVisiting");
    default:
      return value ?? "";
  }
}

export function formatStudentStatus(
  value: string,
  tStudents: (
    key:
      | "statusApplied"
      | "statusActive"
      | "statusTransferred"
      | "statusGraduated"
      | "statusWithdrawn",
  ) => string,
): string {
  switch (value) {
    case "applied":
      return tStudents("statusApplied");
    case "active":
      return tStudents("statusActive");
    case "transferred":
      return tStudents("statusTransferred");
    case "graduated":
      return tStudents("statusGraduated");
    case "withdrawn":
      return tStudents("statusWithdrawn");
    default:
      return value;
  }
}

export function formatStudentGender(
  value: string,
  tStudents: (key: "genderMale" | "genderFemale" | "genderOther") => string,
): string {
  switch (value) {
    case "male":
      return tStudents("genderMale");
    case "female":
      return tStudents("genderFemale");
    case "other":
      return tStudents("genderOther");
    default:
      return value;
  }
}

export function formatEnrollmentStatus(
  value: string,
  tProf: (
    key:
      | "enrollmentActive"
      | "enrollmentTransferred"
      | "enrollmentCompleted"
      | "enrollmentWithdrawn",
  ) => string,
): string {
  switch (value) {
    case "active":
      return tProf("enrollmentActive");
    case "transferred":
      return tProf("enrollmentTransferred");
    case "completed":
      return tProf("enrollmentCompleted");
    case "withdrawn":
      return tProf("enrollmentWithdrawn");
    default:
      return value;
  }
}

export function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const datePart = iso.slice(0, 10);
  const parts = datePart.split("-");
  if (parts.length !== 3) return iso;
  const year = Number.parseInt(parts[0] ?? "", 10);
  const monthIdx = Number.parseInt(parts[1] ?? "", 10) - 1;
  const day = Number.parseInt(parts[2] ?? "", 10);
  const month = MONTH_SHORT[monthIdx];
  if (!year || !month || !day) return iso;
  return `${day} ${month} ${year}`;
}
