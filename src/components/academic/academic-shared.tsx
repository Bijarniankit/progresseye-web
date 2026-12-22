"use client";

import { AlertCircle, AlertTriangle, UserCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ApiProblemError } from "@/lib/api/client";
import { resolveErrorAction } from "@/lib/api/error-map";
import type {
  SectionResponseDtoClassTeacher,
  SectionSubjectResponseDtoTeacher,
} from "@/lib/api/generated/model";

export type AcademicTeacherRef = SectionResponseDtoClassTeacher | SectionSubjectResponseDtoTeacher;

export function mapAcademicError(
  err: unknown,
  t: (key: "errorStructureInUse" | "errorConflict" | "errorValidation" | "errorGeneric") => string,
): string {
  if (err instanceof ApiProblemError) {
    const resolved = resolveErrorAction(err.status, err.problem.code);
    if (resolved.action === "SHOW_STRUCTURE_IN_USE") {
      return t("errorStructureInUse");
    }
    if (resolved.action === "SHOW_CONFLICT") {
      return t("errorConflict");
    }
    if (resolved.action === "SHOW_VALIDATION_ERROR") {
      const firstReason = err.problem.invalidParams?.[0]?.reason;
      return firstReason || t("errorValidation");
    }
  }
  return t("errorGeneric");
}

export function TeacherAssignmentCell({
  teacher,
  canWrite,
  onAssignClick,
}: {
  teacher: AcademicTeacherRef | null;
  canWrite: boolean;
  onAssignClick?: () => void;
}) {
  const t = useTranslations("app.academic");

  const unavailableLabel =
    teacher && !teacher.isAvailable
      ? teacher.unavailableReason === "deleted"
        ? t("teacherUnavailableDeleted")
        : teacher.unavailableReason === "role_removed"
          ? t("teacherUnavailableRoleRemoved")
          : t("teacherUnavailableInactive")
      : null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {teacher ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-text)]">
            <UserCheck className="h-3.5 w-3.5 text-[var(--color-text-muted)]" />
            {teacher.firstName} {teacher.lastName}
          </span>
          {!teacher.isAvailable && unavailableLabel && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-badge-warning-border)] bg-[var(--color-badge-warning-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-badge-warning-text)]">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              {unavailableLabel}
            </span>
          )}
        </div>
      ) : (
        <span className="text-sm text-[var(--color-text-muted)]">{t("unassignedTeacher")}</span>
      )}
      {canWrite && onAssignClick && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          onClick={onAssignClick}
        >
          {teacher ? t("reassignTeacher") : t("assignTeacher")}
        </Button>
      )}
    </div>
  );
}

export function AcademicErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-status-danger-border)] bg-[var(--color-status-danger-bg)] p-3.5 text-sm text-[var(--color-status-danger-text)]"
    >
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  );
}

const SHORT_DATE_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const FULL_DATE_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function formatAcademicDate(isoDate: string, fmt: Intl.DateTimeFormat): string {
  const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? isoDate : fmt.format(parsed);
}

export function AcademicDateRange({ startDate, endDate }: { startDate: string; endDate: string }) {
  const startShort = formatAcademicDate(startDate, SHORT_DATE_FMT);
  const endShort = formatAcademicDate(endDate, SHORT_DATE_FMT);
  const startFull = formatAcademicDate(startDate, FULL_DATE_FMT);
  const endFull = formatAcademicDate(endDate, FULL_DATE_FMT);

  return (
    <span className="text-xs text-[var(--color-text-muted)]">
      <span aria-hidden="true">
        <time dateTime={startDate}>{startShort}</time> — <time dateTime={endDate}>{endShort}</time>
      </span>
      <span className="sr-only">
        {startFull} to {endFull}
      </span>
    </span>
  );
}
